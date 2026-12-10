"use client";

import { useTransientText } from "./useTransientText";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpIcon, ArrowUpRightIcon, CaretDownIcon, GitPullRequestIcon, PulseIcon, SparkleIcon } from "@phosphor-icons/react";
import { ReadcodeLogo } from "@/components/ui/ReadcodeLogo";
import type { Agent, Project, Thread, WorkspaceActivity } from "./api";
import "./notch.css";

type Layout = {
  mode: "physical" | "physical-edge" | "mac-fallback" | "virtual";
  expanded: boolean;
  handoff?: { project?: string; thread?: string; revision: number };
};
type Bridge = {
  layout: () => Promise<Layout | undefined>;
  setExpanded: (value: boolean, reducedMotion: boolean) => Promise<Layout | undefined>;
  openWorkspace: (project?: string, thread?: string) => Promise<void>;
  onLayout: (listener: (layout: Layout) => void) => () => void;
};
type Pull = { number: number; title: string; state: string; url: string; updated_at: string | null };
type Check = { id: number; name: string; status: string };
type DecisionResult = { url: string | null; output: string | null };

declare global {
  interface Window { universalNotch?: Bridge }
}

class SessionRequired extends Error {}
class ActivityUnavailable extends Error {}

async function request<T>(path: string, signal?: AbortSignal, data?: object): Promise<T> {
  const response = await fetch(`/api/workspace/${path}`, {
    signal: signal ?? AbortSignal.timeout(105_000),
    cache: "no-store",
    ...(data && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  });
  if (response.status === 401) throw new SessionRequired("Sign in to Readcode.");
  if (path === "activity" && response.status === 404) throw new ActivityUnavailable();
  const json = await response.json();
  if (!response.ok) throw new Error(json.message ?? "Readcode could not complete this request.");
  return json as T;
}

export default function UniversalNotch() {
  const bridge = useRef<Bridge>(undefined);
  const lastHandoff = useRef(0);
  const promptInput = useRef<HTMLTextAreaElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  const expansionRequest = useRef<{ expanded: boolean }>(null);
  const [layout, setLayout] = useState<Layout>();
  const [browser, setBrowser] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean>();
  const [online, setOnline] = useState(true);
  const [activityAvailable, setActivityAvailable] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [activity, setActivity] = useState<WorkspaceActivity[]>([]);
  const [projectChoice, setProjectChoice] = useState("");
  const [threadChoice, setThreadChoice] = useState("");
  const [agentChoice, setAgentChoice] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [pulls, setPulls] = useState<Pull[]>([]);
  const pullSnapshot = useRef<{ project: string; items: Pull[] }>(undefined);
  const [updatedPulls, setUpdatedPulls] = useState<number[]>([]);
  const [pullChoice, setPullChoice] = useState(0);
  const [checks, setChecks] = useState<Check[]>();
  const [gitError, setGitError] = useState("");
  const [checkError, setCheckError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useTransientText();
  const [notice, setNotice] = useTransientText();
  const [reply, setReply] = useState("");
  const [decision, setDecision] = useState<DecisionResult>();
  const project = projects.find(item => item.id === projectChoice) ?? projects[0];
  const projectId = project?.id;
  const expanded = layout?.expanded ?? false;
  const thread = threads.find(item => item.id === threadChoice);
  const agentId = agentChoice || thread?.agent_id || agents.find(agent => agent.available)?.id || "";
  const active = activity.filter(item => item.status === "running");
  const approvals = activity.filter(item => item.kind === "approval" && item.status === "pending");
  const recent = activity.filter(item => item.status !== "pending" && item.status !== "running");
  const pull = pulls.find(item => item.number === pullChoice);
  const pullNumber = pull?.number;
  const layoutReady = Boolean(layout);

  const applyLayout = useCallback((next: Layout) => {
    setLayout(next);
    const transfer = next.handoff;
    if (!transfer || transfer.revision <= lastHandoff.current) return;
    lastHandoff.current = transfer.revision;
    setProjectChoice(transfer.project ?? "");
    setThreadChoice(transfer.thread ?? "");
    setAgentChoice("");
    setPullChoice(0);
    setChecks(undefined);
    setReply("");
  }, []);

  useEffect(() => {
    bridge.current = window.universalNotch;
    const api = bridge.current;
    if (!api) {
      const frame = requestAnimationFrame(() => setBrowser(true));
      return () => cancelAnimationFrame(frame);
    }
    const off = api.onLayout(applyLayout);
    void api.layout().then(value => { if (value) applyLayout(value); }).catch(() => setBrowser(true));
    return off;
  }, [applyLayout]);

  useEffect(() => {
    if (expanded && signedIn) promptInput.current?.focus({ preventScroll: true });
  }, [expanded, signedIn, layout?.handoff?.revision]);

  const refreshActivity = useCallback(async (signal?: AbortSignal) => {
    try {
      const items = await request<WorkspaceActivity[]>("activity", signal);
      if (signal?.aborted) return;
      setActivity(items);
      setSignedIn(true);
      setOnline(true);
      setActivityAvailable(true);
    } catch (problem) {
      if (signal?.aborted) return;
      if (problem instanceof SessionRequired) {
        setSignedIn(false);
        setOnline(true);
        setActivity([]);
        setProjects([]);
        setAgents([]);
        setThreads([]);
        setPulls([]);
        pullSnapshot.current = undefined;
        setUpdatedPulls([]);
        setChecks(undefined);
        setProjectChoice("");
        setThreadChoice("");
        setAgentChoice("");
        setPullChoice(0);
        setDecision(undefined);
        setNotice("");
        setPrompt("");
        setReply("");
      } else if (problem instanceof ActivityUnavailable) {
        setActivityAvailable(false);
        try {
          const session = await fetch("/api/account", { signal, cache: "no-store" });
          if (!session.ok) throw new Error("Session unavailable");
          const { account } = await session.json();
          if (!signal?.aborted) {
            setSignedIn(Boolean(account));
            setOnline(true);
          }
        } catch {
          if (!signal?.aborted) setOnline(false);
        }
      } else setOnline(false);
    }
  }, []);

  useEffect(() => {
    if (!layoutReady) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      await refreshActivity(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(tick, expanded ? 3000 : 6500);
    }
    void tick();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [layoutReady, expanded, refreshActivity]);

  useEffect(() => {
    if (!expanded || !signedIn) return;
    const controller = new AbortController();
    Promise.all([request<Project[]>("projects", controller.signal), request<Agent[]>("agents", controller.signal)])
      .then(([items, choices]) => {
        if (controller.signal.aborted) return;
        setProjects(items);
        setAgents(choices);
      })
      .catch((problem: Error) => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [expanded, signedIn]);

  useEffect(() => {
    if (!expanded || !signedIn || !projectId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const items = await request<Thread[]>(`projects/${projectId}/threads`, controller.signal);
        if (!controller.signal.aborted) setThreads(items);
      } catch (problem) {
        if (!controller.signal.aborted) setError((problem as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 8000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [projectId, expanded, signedIn]);

  useEffect(() => {
    if (!signedIn || !projectId || !project?.repository_url?.match(/^https:\/\/(github\.com|gitlab\.com)\//)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const items = await request<Pull[]>(`projects/${projectId}/pull-requests`, controller.signal);
        if (!controller.signal.aborted) {
          const previous = pullSnapshot.current;
          if (previous?.project === projectId) {
            const prior = new Map(previous.items.map(item => [item.number, item]));
            const changes = items.filter(item => {
              const old = prior.get(item.number);
              return !old || old.updated_at !== item.updated_at || old.state !== item.state;
            });
            if (changes.length) setUpdatedPulls(numbers => [...new Set([...numbers, ...changes.map(item => item.number)])]);
          }
          pullSnapshot.current = { project: projectId, items };
          setPulls(items);
          setGitError("");
        }
      } catch (problem) {
        if (!controller.signal.aborted) setGitError((problem as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, expanded ? 120000 : 180000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [expanded, signedIn, projectId, project?.repository_url]);

  useEffect(() => {
    if (!expanded || !signedIn || !projectId || !pullNumber) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await request<{ checks: Check[] }>(`projects/${projectId}/pull-requests/${pullNumber}/checks`, controller.signal);
        if (!controller.signal.aborted) {
          setChecks(result.checks);
          setCheckError("");
        }
      } catch (problem) {
        if (!controller.signal.aborted) setCheckError((problem as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 300000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [expanded, signedIn, projectId, pullNumber]);

  async function toggle(nextExpanded = !(expansionRequest.current?.expanded ?? expanded)) {
    const request = { expanded: nextExpanded };
    expansionRequest.current = request;
    try {
      const next = await bridge.current?.setExpanded(nextExpanded, matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (next && expansionRequest.current === request) {
        applyLayout(next);
        if (!next.expanded) toggleButton.current?.focus();
      }
    } catch (problem) {
      if (expansionRequest.current === request) setError((problem as Error).message);
    } finally {
      if (expansionRequest.current === request) expansionRequest.current = null;
    }
  }

  async function perform(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
      void refreshActivity();
    }
  }

  async function startTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectId || !prompt.trim() || !agentId) return;
    await perform(async () => {
      setReply("");
      const title = Array.from(prompt.trim().replace(/\s+/g, " ")).slice(0, 80).join("");
      const destination = thread ?? await request<Thread>(`projects/${projectId}/threads`, undefined, { title, agent_id: agentId });
      const selected = thread && agentId !== thread.agent_id
        ? await request<Thread>(`threads/${thread.id}/agent`, undefined, { agent_id: agentId })
        : destination;
      setThreads(items => [selected, ...items.filter(item => item.id !== selected.id)]);
      setThreadChoice(selected.id);
      setAgentChoice("");
      const data = { conversation_id: selected.id, prompt: prompt.trim() };
      const result = await request<{ answer: string }>("chat", undefined, data);
      setReply(result.answer);
      setPrompt("");
      setNotice("Agent reply saved to the workspace thread.");
    });
  }

  function renderActivity(item: WorkspaceActivity) {
    const agent = agents.find(choice => choice.id === item.agent_id)?.model ?? item.agent_id;
    return <li key={item.id} className="notch-row">
      <div><strong>{item.label}</strong><small>{[item.project, agent, item.kind === "terminal" && "Terminal"].filter(Boolean).join(" · ")}</small></div>
      <span key={item.status} className="notch-status" data-status={item.status}>{item.status}</span>
      {item.agent_id && item.kind !== "approval" && item.status === "running" && <progress aria-label="Agent is responding" />}
      <button className="notch-text-button" type="button" onClick={() => void bridge.current?.openWorkspace(item.project_id, item.thread_id ?? undefined)}>Open workspace</button>
      {item.status === "pending" && <div className="notch-row-actions">
        {[true, false].map(approved => <button key={String(approved)} type="button" disabled={busy} onClick={() => void perform(async () => {
          setDecision(undefined);
          const answer = await request<DecisionResult>(`activity/${item.id}/decision`, undefined, { approved });
          setDecision(answer);
          setNotice(approved ? "Action approved." : "Action rejected.");
        })}>{approved ? "Approve and run" : "Reject"}</button>)}
      </div>}
    </li>;
  }

  const summary = !online ? "Connection unavailable" : signedIn === false ? "Sign in to Readcode" :
    approvals.length ? `${approvals.length} awaiting approval` :
    active.length ? `${active.length} running` : updatedPulls.length ? `${updatedPulls.length} PR updates` : "Readcode";

  if (browser) return <main className="notch-browser">Universal Notch opens automatically in the Readcode desktop app.</main>;
  return <main className="notch" data-mode={layout?.mode} data-expanded={expanded} data-active={active.length > 0 || busy}
    onKeyDown={event => {
      if (event.key === "Escape" && (expansionRequest.current?.expanded ?? expanded)) void toggle(false);
    }}>
    {layout && <>
      <button ref={toggleButton} type="button" className="notch-toggle" aria-expanded={expanded} aria-controls="notch-content" onClick={() => void toggle()}>
        <ReadcodeLogo width={29} height={29} /><span key={summary} className="notch-summary">{summary}</span>
        <CaretDownIcon size={14} className="notch-caret" aria-hidden="true" />
      </button>
      <div className="notch-content" id="notch-content" aria-hidden={!expanded} inert={!expanded}>
        <button className="notch-return" type="button" onClick={() => void bridge.current?.openWorkspace()}>
          Return to Readcode <ArrowUpRightIcon size={13} aria-hidden="true" />
        </button>
        {!online && <p className="notch-error" role="status">Readcode is unreachable. Reconnecting automatically.</p>}
        {signedIn === false && <button type="button" onClick={() => void bridge.current?.openWorkspace()}>Open Readcode to sign in</button>}
        {signedIn && <>
          <section className="notch-composer" aria-label="Send a prompt">
            <h1><SparkleIcon size={16} aria-hidden="true" /> Send a prompt</h1>
            <form onSubmit={startTask}>
              <label className="notch-prompt">Prompt<textarea ref={promptInput} value={prompt} maxLength={12000} rows={2}
                placeholder="What should the agent work on?" disabled={busy} onChange={event => setPrompt(event.target.value)}
                onKeyDown={event => {
                  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }} /></label>
              <button className="notch-send" type="submit" disabled={busy || !projectId || !prompt.trim() || !agents.some(agent => agent.available && agent.id === agentId)}>
                <ArrowUpIcon size={15} aria-hidden="true" /> {busy ? "Working…" : "Send prompt"}
              </button>
            </form>
            <div className="notch-context">
              <label>Project<select value={projectId ?? ""} disabled={busy} onChange={event => {
                setProjectChoice(event.target.value);
                setThreadChoice("");
                setAgentChoice("");
                setThreads([]);
                setPulls([]);
                setUpdatedPulls([]);
                setPullChoice(0);
                setChecks(undefined);
                setGitError("");
                setCheckError("");
                setReply("");
              }}>
                {!projects.length && <option value="">No projects</option>}
                {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select></label>
              <label>Thread<select value={thread?.id ?? ""} disabled={busy} onChange={event => {
                setThreadChoice(event.target.value);
                setAgentChoice("");
                setReply("");
              }}>
                <option value="">New thread</option>
                {threads.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select></label>
              <label>Agent<select value={agentId} disabled={busy} onChange={event => setAgentChoice(event.target.value)}>
                {!agentId && <option value="">None available</option>}
                {agents.map(agent => <option key={agent.id} value={agent.id} disabled={!agent.available}>{agent.model}</option>)}
              </select></label>
            </div>
            {reply && <div className="notch-reply" role="status"><strong>Agent reply</strong><p>{reply}</p></div>}
          </section>
          <section aria-label="Activity">
            <h2><PulseIcon size={15} aria-hidden="true" /> Activity</h2>
            {!activityAvailable && <p>Update the Readcode API to see live activity here.</p>}
            {approvals.length > 0 && <ul>{approvals.map(renderActivity)}</ul>}
            {active.length > 0 && <ul>{active.map(renderActivity)}</ul>}
            {activityAvailable && !active.length && !approvals.length && <p>No tasks running.</p>}
            {recent.length > 0 && <details><summary>Recent activity</summary><ul>{recent.slice(0, 12).map(renderActivity)}</ul></details>}
            <div className="notch-row-actions">
              <button type="button" onClick={() => void bridge.current?.openWorkspace(projectId, thread?.id)}>Open workspace</button>
              {thread && <button type="button" disabled={busy || !agentId || agentId === thread.agent_id} onClick={() => void perform(async () => {
                const updated = await request<Thread>(`threads/${thread.id}/agent`, undefined, { agent_id: agentId });
                setThreads(items => items.map(item => item.id === updated.id ? updated : item));
                setNotice("Agent selected for the next request.");
              })}>Switch agent</button>}
            </div>
          </section>
          {project?.repository_url && <section aria-label="Pull requests and CI">
            <h2><GitPullRequestIcon size={15} aria-hidden="true" /> Pull requests and CI</h2>
            {gitError && <p className="notch-error" role="status">{gitError}</p>}
            <ul>{pulls.slice(0, 8).map(item => <li key={item.number} className="notch-row">
              <a href={item.url} target="_blank" rel="noopener noreferrer">#{item.number} {item.title}</a>
              <span className="notch-status">{updatedPulls.includes(item.number) ? `Updated · ${item.state}` : item.state}</span>
              <button type="button" className="notch-text-button" onClick={() => {
                setPullChoice(item.number);
                if (item.number !== pullChoice) setChecks(undefined);
                setCheckError("");
                setUpdatedPulls(numbers => numbers.filter(number => number !== item.number));
              }}>View checks</button>
            </li>)}</ul>
            {pullNumber && <div aria-live="polite">
              <strong>Checks for #{pullNumber}</strong>
              {checkError ? <p className="notch-error">{checkError}</p> : !checks ? <p>Loading checks…</p> : !checks.length ? <p>No checks reported.</p> :
                <ul>{checks.map((check, index) => <li key={`${check.id}:${index}`} className="notch-row">
                  <span>{check.name}</span><span className="notch-status" data-status={check.status}>{check.status.replaceAll("_", " ")}</span>
                </li>)}</ul>}
            </div>}
          </section>}
          {decision?.url && <a href={decision.url} target="_blank" rel="noopener noreferrer">Open approved link ↗</a>}
          {decision?.output && <pre tabIndex={0}>{decision.output}</pre>}
        </>}
        {error && <p className="notch-error notch-feedback" role="alert">{error}</p>}
        {notice && <p className="notch-feedback" role="status">{notice}</p>}
      </div>
    </>}
  </main>;
}
