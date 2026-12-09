"use client";

import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { XIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Agent, type Project } from "./api";

type Schedule = {
  id: string; project_id: string; prompt: string; run_at: string | null;
  timezone: string; recurrence: string; status: string; last_run_id: string | null; last_result: string | null;
  created_at: string;
};
type Run = { id: string; state: string; thread_id: string | null; result: string | null; attempts: number };
type Notice = { id: string; kind: string; text: string; created_at: string };

export default function ScheduledTasks({ projects, agents, selectedProject, selectedAgent, prompt, openRequest, onOpenThread, portal }: {
  projects: Project[]; agents: Agent[]; selectedProject: string; selectedAgent: string;
  prompt: string; openRequest: number; onOpenThread: (projectId: string, threadId: string) => void;
  portal: RefObject<HTMLElement | null>;
}) {
  const submitting = useRef(false);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Schedule[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [runs, setRuns] = useState<Record<string, Run[]>>({});
  const [text, setText] = useState(prompt);
  const [projectId, setProjectId] = useState(selectedProject);
  const [agentId, setAgentId] = useState(selectedAgent);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [zone, setZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [repeat, setRepeat] = useState("once");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [seenRequest, setSeenRequest] = useState(openRequest);
  if (openRequest !== seenRequest) {
    setSeenRequest(openRequest);
    if (openRequest) {
      setText(prompt);
      setProjectId(selectedProject);
      setAgentId(selectedAgent);
      setOpen(true);
    }
  }
  function changeOpen(value: boolean) {
    if (submitting.current) return;
    setOpen(value);
    if (!value) { setError(""); setSuccess(""); setEditingId(""); }
  }
  async function refresh() {
    const [tasks, notifications] = await Promise.all([
      workspaceRequest<Schedule[]>("schedules"), workspaceRequest<Notice[]>("notifications"),
    ]);
    setItems(tasks); setNotices(notifications);
  }
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => { void refresh().catch(error => setError(error.message)); }, 0);
    const interval = window.setInterval(() => { void refresh().catch(() => {}); }, 10000);
    return () => { window.clearTimeout(timer); window.clearInterval(interval); };
  }, [open]);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!text.trim() || !projectId || !agentId || !time) { setError("Complete every required field."); return; }
    submitting.current = true;
    setBusy(true); setError(""); setSuccess("");
    try {
      await workspaceRequest(editingId ? `schedules/${editingId}/edit` : "schedules", { project_id: projectId, agent_id: agentId, prompt: text,
        run_at: `${date}T${time}:00`, timezone: zone, recurrence: repeat });
      setSuccess(editingId ? "Scheduled task updated." : "Scheduled task created.");
      setEditingId("");
      await refresh();
    } catch (problem) { setError((problem as Error).message); }
    finally { submitting.current = false; setBusy(false); }
  }
  async function act(id: string, action: "cancel" | "pause" | "resume" | "run") {
    setError("");
    try { await workspaceRequest(`schedules/${id}/${action}`, {}); await refresh(); }
    catch (problem) { setError((problem as Error).message); }
  }
  async function showRuns(id: string) {
    try { const result = await workspaceRequest<Run[]>(`schedules/${id}/runs`); setRuns(current => ({ ...current, [id]: result })); }
    catch (problem) { setError((problem as Error).message); }
  }
  return <div className="workspace-schedule">
    <button type="button" className="workspace-quiet" onClick={() => {
      setText(prompt); setProjectId(selectedProject); setAgentId(selectedAgent); changeOpen(true);
    }}>Schedule agent task</button>
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Portal container={portal}>
        <Dialog.Backdrop className="workspace-source-backdrop workspace-project-source-backdrop" />
        <Dialog.Popup className="workspace-source-popup workspace-project-source-popup workspace-schedule-popup">
          <div className="workspace-source-top">
            <Dialog.Title>Schedule agent task</Dialog.Title>
            <Dialog.Close className="workspace-icon" aria-label="Close scheduled tasks" disabled={busy}><XIcon size={17} /></Dialog.Close>
          </div>
          <div className="workspace-schedule-body">
      <form className="workspace-stack workspace-source-form workspace-schedule-form" onSubmit={create}>
        <label>Prompt<textarea required maxLength={12000} rows={4} value={text} disabled={busy} onChange={event => setText(event.target.value)} /></label>
        <div className="workspace-schedule-grid"><label>Execution date<input required type="date" value={date} disabled={busy} onChange={event => setDate(event.target.value)} /></label>
          <div className="workspace-schedule-time"><span>Execution time</span><details><summary aria-label="Choose execution time">{time || "Choose time"}</summary><div className="workspace-schedule-time-columns">{[24, 60].map((count, column) => <div key={count} role="group" aria-label={column ? "Minutes" : "Hours"}>{Array.from({ length: count }, (_, value) => { const part = String(value).padStart(2, "0"); const selected = time.split(":"); return <button key={part} type="button" aria-pressed={selected[column] === part} disabled={busy} onClick={event => { const next = column ? `${selected[0] || "00"}:${part}` : `${part}:${selected[1] || "00"}`; setTime(next); event.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" }); }}>{part}</button>; })}</div>)}</div></details></div></div>
        <div className="workspace-schedule-grid"><label>Timezone<select required value={zone} disabled={busy} onChange={event => setZone(event.target.value)}>
          {[...new Set([zone, "UTC", "Asia/Kolkata", "America/New_York", "America/Los_Angeles", "Europe/London"])].map(value => <option key={value}>{value}</option>)}
        </select></label><label>Repeat<select value={repeat} disabled={busy} onChange={event => setRepeat(event.target.value)}>
          <option value="once">One time</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
        </select></label></div>
        <label>Repository<select required value={projectId} disabled={busy} onChange={event => setProjectId(event.target.value)}>
          <option value="">Choose repository</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select></label>
        <label>Model<select required value={agentId} disabled={busy} onChange={event => setAgentId(event.target.value)}>
          <option value="">Choose model</option>{agents.filter(agent => agent.available).map(agent => <option key={agent.id} value={agent.id}>{agent.label}</option>)}
        </select></label>
        <button className="workspace-action" type="submit" disabled={busy}>{busy ? "Saving…" : editingId ? "Save changes" : "Schedule task"}</button>
      </form>
      {error && <p role="alert" className="workspace-alert">{error}</p>}
      {success && <p role="status" className="workspace-repo-notice">{success}</p>}
      <h3>Scheduled tasks</h3>
      {items.map(item => <article key={item.id} className="workspace-schedule-item">
        <strong>{item.prompt}</strong><small>{projects.find(project => project.id === item.project_id)?.name ?? "Repository"} · {item.status} · {item.recurrence}</small>
        <small>Next: {item.run_at ? new Date(item.run_at).toLocaleString() : "None"} · Created: {new Date(item.created_at).toLocaleDateString()}</small>
        {item.last_result && <p>{item.last_result.slice(0, 240)}</p>}
        <div><button className="workspace-quiet" type="button" onClick={() => void showRuns(item.id)}>Results</button>
          {["SCHEDULED", "PAUSED"].includes(item.status) && <button className="workspace-quiet" type="button" onClick={() => {
            setEditingId(item.id); setText(item.prompt); setProjectId(item.project_id); setZone(item.timezone); setRepeat(item.recurrence);
            if (item.run_at) {
              const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: item.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(item.run_at)).map(part => [part.type, part.value]));
              setDate(`${parts.year}-${parts.month}-${parts.day}`); setTime(`${parts.hour}:${parts.minute}`);
            }
          }}>Edit</button>}
          {item.status === "SCHEDULED" && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "pause")}>Pause</button>}
          {item.status === "PAUSED" && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "resume")}>Resume</button>}
          {["SCHEDULED", "PAUSED", "FAILED"].includes(item.status) && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "run")}>Run now</button>}
          {!["COMPLETED", "CANCELLED"].includes(item.status) && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "cancel")}>Cancel</button>}</div>
        {runs[item.id]?.map(run => <div key={run.id}><small>{run.state} · attempt {run.attempts}</small><p>{run.result}</p>
          {run.thread_id && <button className="workspace-quiet" type="button" onClick={() => { onOpenThread(item.project_id, run.thread_id!); changeOpen(false); }}>Open conversation</button>}</div>)}
      </article>)}
      {notices.length > 0 && <><h3>Notifications</h3>{notices.slice(0, 10).map(notice => <p key={notice.id}>{notice.text} · {new Date(notice.created_at).toLocaleString()}</p>)}</>}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
