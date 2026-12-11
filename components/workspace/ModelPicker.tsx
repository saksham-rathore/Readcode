"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import { ArrowRightIcon, CaretDownIcon, CheckIcon, CpuIcon, CubeIcon, GithubLogoIcon, PlusIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Agent } from "./api";

function ProviderIcon({ agent }: { agent: Agent }) {
  if (agent.id === "cursor") return <CubeIcon size={16} weight="fill" />;
  if (agent.id === "copilot") return <GithubLogoIcon size={16} weight="fill" />;
  if (agent.provider === "groq" || agent.label === "Groq") return <CpuIcon size={16} weight="fill" />;
  if (agent.id.startsWith("custom-") && !agent.provider) return <span className="workspace-model-monogram" aria-hidden="true">{agent.label.slice(0, 1).toUpperCase()}</span>;
  if (agent.provider === "anthropic") return <Image src="/landing/providers/claude-color.png" alt="" width={16} height={16} />;
  if (agent.provider === "gemini") return <Image src="/landing/providers/gemini-color.png" alt="" width={16} height={16} />;
  if (agent.provider === "xai") return <Image src="/landing/providers/grok.png" alt="" width={16} height={16} />;
  const name = agent.label.toLowerCase();
  const file = name.includes("anthropic") ? "claude-color.png" : name.includes("gemini") ? "gemini-color.png" : name.includes("grok") ? "grok.png" : "openai.png";
  return <Image src={`/landing/providers/${file}`} alt="" width={16} height={16} />;
}

function providerName(agent: Agent) {
  const names: Record<string, string> = { anthropic: "Anthropic", openai: "OpenAI", gemini: "Google Gemini", groq: "Groq", xai: "Grok" };
  return agent.provider ? names[agent.provider] ?? agent.label : agent.id.startsWith("custom-") ? "My agents" : agent.label === "xAI Grok" ? "Grok" : agent.label;
}

function modelName(agent: Agent) {
  if (agent.id.startsWith("custom-")) return agent.label;
  if (agent.label === "xAI Grok") return agent.model.replace(/^grok-/i, "Grok ").replaceAll("-", " ");
  if (agent.label === "Google Gemini") return agent.model.replace(/^gemini-/i, "Gemini ").replaceAll("-", " ").replace(/\bflash\b/i, "Flash");
  return agent.model;
}

export default function ModelPicker({ agents, error, selectedId, providerFilter, locked, onSelect, onManageAgents, onConnected, openRequest = 0, schedule = false, onUnavailable }: {
  agents: Agent[] | null;
  error: string;
  selectedId: string;
  providerFilter?: string | null;
  locked: boolean;
  onSelect: (agentId: string, scope: "this" | "all") => void;
  onManageAgents: () => void;
  onConnected: () => void;
  openRequest?: number;
  schedule?: boolean;
  onUnavailable?: (message: string) => void;
}) {
  const portalContainer = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"this" | "all">("this");
  const [cursorKey, setCursorKey] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [selectionMessage, setSelectionMessage] = useState("");
  const [search, setSearch] = useState("");
  const [showCursorForm, setShowCursorForm] = useState(false);
  useEffect(() => {
    if (!openRequest) return;
    const timer = window.setTimeout(() => setOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [openRequest]);
  const placeholders: Agent[] = [
    { id: "cursor", label: "Cursor", model: "Cursor", available: false },
    { id: "copilot", label: "GitHub Copilot", model: "GitHub Copilot", available: false },
  ];
  const options = [...(agents ?? []), ...placeholders.filter(item => !agents?.some(agent => agent.id === item.id))];
  const selected = options.find(agent => agent.id === selectedId);
  const selectedName = selected ? modelName(selected) : "Models";
  const activeProvider = schedule ? null : providerFilter ?? selected?.provider;
  const query = search.trim().toLowerCase();
  const modelGroups = Object.values(options.filter(agent => agent.id !== "cursor" && agent.id !== "copilot" && (!schedule || agent.available) && (!activeProvider || agent.provider === activeProvider && agent.available) && (!query || `${agent.label} ${agent.model}`.toLowerCase().includes(query))).reduce<Record<string, Agent[]>>((groups, agent) => {
    const provider = providerName(agent);
    (groups[provider] ??= []).push(agent);
    return groups;
  }, {}));
  const connectedServices = options.filter(agent => (agent.id === "cursor" || agent.id === "copilot") && agent.available);
  const disconnectedServices = options.filter(agent => (agent.id === "cursor" || agent.id === "copilot") && !agent.available);

  function choose(agent: Agent) {
    if (agent.access === "plan_required") {
      const message = "This model is included with an active Plus or Pro plan. You can add your own API key below.";
      setSelectionMessage(message);
      onUnavailable?.(message);
      return;
    }
    if (schedule && (!agent.available || agent.id === "cursor" || agent.id === "copilot")) {
      onUnavailable?.(agent.available ? "Scheduled tasks currently require an API model." : `${agent.label} is unavailable. Connect it in Agent setup before scheduling.`);
      return;
    }
    if (!agent.available) {
      if (agent.id === "cursor") { setShowCursorForm(true); setConnectError(""); }
      else if (agent.id === "copilot") router.push("/api/account/oauth/github?mode=connect");
      else { setSelectionMessage(""); setOpen(false); onManageAgents(); }
      return;
    }
    onSelect(agent.id, scope);
    setSelectionMessage("");
    setSearch("");
    setOpen(false);
  }

  async function connectCursor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (connecting) return;
    setConnecting(true);
    setConnectError("");
    try {
      await workspaceRequest("connections/cursor", { api_key: cursorKey });
      setCursorKey("");
      setShowCursorForm(false);
      onConnected();
    } catch (reason) { setConnectError((reason as Error).message); }
    finally { setConnecting(false); }
  }

  return <div className={schedule ? "workspace-model-control workspace-schedule-model-control" : "workspace-model-control"} ref={portalContainer}>
    <Popover.Root open={open} onOpenChange={value => { setOpen(value); if (!value) { setShowCursorForm(false); setConnectError(""); setSelectionMessage(""); setSearch(""); } }}>
      <Popover.Trigger className="workspace-model-trigger" type="button" aria-label={selected ? `Models, current model ${selectedName}` : "Models"}>
        <span>{selectedName}</span><CaretDownIcon size={13} weight="bold" />
      </Popover.Trigger>
      <Popover.Portal container={portalContainer}>
        <Popover.Positioner className={schedule ? "workspace-model-positioner workspace-schedule-model-positioner" : "workspace-model-positioner"} side={schedule ? "bottom" : "top"} align={schedule ? "start" : "end"} sideOffset={schedule ? 6 : 9} collisionPadding={12}>
          <Popover.Popup className="workspace-model-popup workspace-model-popup-ref">
            {showCursorForm ? <form className="workspace-cursor-connect" onSubmit={connectCursor}>
              <strong>Connect Cursor</strong>
              <p>Paste a Cursor API key to use your Cursor account in Readcode.</p>
              <input type="password" autoFocus autoComplete="off" aria-label="Cursor API key" placeholder="Cursor API key" value={cursorKey} onChange={event => setCursorKey(event.target.value)} />
              {connectError && <small role="alert">{connectError}</small>}
              <div><button type="button" onClick={() => setShowCursorForm(false)}>Back</button><button type="submit" disabled={connecting || cursorKey.trim().length < 12}>{connecting ? "Connecting…" : "Connect"}</button></div>
            </form> : <>
              {error && <p className="workspace-model-message" role="status">{error}</p>}
              {selectionMessage && <p className="workspace-model-message" role="status">{selectionMessage}</p>}
              {!agents && !error && <p className="workspace-model-message" role="status">Loading models…</p>}
              <label className="workspace-model-search"><input type="search" aria-label="Search models" placeholder="Search models" value={search} onChange={event => setSearch(event.target.value)} /></label>
              <div className="workspace-model-groups">
                {modelGroups.map(group => <section className="workspace-provider-group" key={providerName(group[0])}>
                  <h3><span className="workspace-provider-heading-icon" aria-hidden="true"><ProviderIcon agent={group[0]} /></span>{providerName(group[0])}</h3>
                  <ul className="workspace-provider-models">{group.map(agent => <li key={agent.id}>
                    <button type="button" aria-pressed={agent.id === selectedId} disabled={locked} onClick={() => choose(agent)}>
                      <span className="workspace-model-name"><strong>{modelName(agent)}</strong>{agent.id.startsWith("custom-") && agent.label !== agent.model && <small>{agent.model}</small>}{agent.access === "plan_required" && <small>Plus or Pro plan</small>}{agent.access === "setup_required" && <small>Provider setup needed</small>}</span>
                      {agent.id === selectedId && <CheckIcon size={16} weight="bold" className="workspace-model-check" aria-hidden="true" />}
                    </button>
                  </li>)}</ul>
                </section>)}
                {modelGroups.length === 0 && <p className="workspace-model-message">{query ? "No matching models." : schedule ? "No API models available. Connect an API key below." : "No models from this provider yet. Connect an API key below."}</p>}
                {!activeProvider && connectedServices.map(agent => <section className="workspace-provider-group" key={agent.id}>
                  <h3><span className="workspace-provider-heading-icon" aria-hidden="true"><ProviderIcon agent={agent} /></span>{agent.label}</h3>
                  <ul className="workspace-provider-models"><li><button type="button" aria-pressed={agent.id === selectedId} disabled={locked} onClick={() => choose(agent)}><span className="workspace-model-name"><strong>{agent.model}</strong></span>{agent.id === selectedId && <CheckIcon size={16} weight="bold" className="workspace-model-check" aria-hidden="true" />}</button></li></ul>
                </section>)}
                {!activeProvider && disconnectedServices.length > 0 && <section className="workspace-model-group workspace-services-group">
                  <h3>Not connected</h3>
                  <ul className="workspace-model-list">{disconnectedServices.map(agent => <li key={agent.id}><button type="button" disabled={locked} onClick={() => choose(agent)}>
                    <span className="workspace-model-provider-icon" aria-hidden="true"><ProviderIcon agent={agent} /></span>
                    <span className="workspace-model-name">{agent.label}</span>
                    <span className="workspace-model-connect">Connect</span>
                  </button></li>)}</ul>
                </section>}
              </div>
              {!schedule && <div className="workspace-model-scope"><span>Use this model for</span><div role="group" aria-label="Model scope"><button type="button" aria-pressed={scope === "this"} onClick={() => setScope("this")}>This bot</button><button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All bots</button></div></div>}
              <div className="workspace-model-footer"><button type="button" onClick={() => { setOpen(false); onManageAgents(); }}><PlusIcon size={17} aria-hidden="true" />More providers or use an API key<ArrowRightIcon size={15} aria-hidden="true" /></button></div>
            </>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
