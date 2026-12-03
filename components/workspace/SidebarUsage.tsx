"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { CaretDownIcon, CubeIcon, GithubLogoIcon, RobotIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Agent } from "./api";

type Budget = { period: string; limit: number; used: number; partial: boolean; resets_at: string };
type Usage = { budgets: Budget[] };

function ModelIcon({ agent }: { agent?: Agent }) {
  if (!agent) return <RobotIcon size={19} aria-hidden="true" />;
  if (agent.id === "cursor") return <CubeIcon size={19} weight="fill" aria-hidden="true" />;
  if (agent.id === "copilot") return <GithubLogoIcon size={19} weight="fill" aria-hidden="true" />;
  if (agent.id.startsWith("custom-")) return <RobotIcon size={19} aria-hidden="true" />;
  const name = agent.label.toLowerCase();
  const file = name.includes("anthropic") ? "claude-color.png" : name.includes("gemini") ? "gemini-color.png" : name.includes("grok") ? "grok.png" : "openai.png";
  return <Image src={`/landing/providers/${file}`} alt="" width={21} height={21} />;
}

function resetLabel(value: string) {
  const days = Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000));
  return days === 0 ? "Resets today" : `Resets in ${days} ${days === 1 ? "day" : "days"}`;
}

export default function SidebarUsage({ agent, onChangeModel }: { agent?: Agent; onChangeModel: () => void }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const result = await workspaceRequest<Usage>("usage", undefined, controller.signal);
        if (!controller.signal.aborted) { setUsage(result); setError(""); }
      } catch (cause) {
        if (!controller.signal.aborted) setError((cause as Error).message);
      }
    }
    void refresh();
    const interval = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30_000);
    return () => { controller.abort(); window.clearInterval(interval); };
  }, []);

  return <section className="workspace-guide-usage" aria-label="Model usage limits">
    <div className="workspace-guide-usage-heading"><strong>Model</strong><button type="button" onClick={onChangeModel} aria-label={`Change model, current model ${agent?.model ?? "none"}`}><span className="workspace-guide-usage-icon"><ModelIcon agent={agent} /></span><span title={agent?.model ?? "Choose a model"}>{agent?.model ?? "Choose a model"}</span><CaretDownIcon size={12} aria-hidden="true" /></button></div>
    <div className="workspace-guide-usage-title"><strong>Usage</strong></div>
    {error && <p role="status">Usage unavailable: {error}</p>}
    {!error && usage === null && <p role="status">Loading usage…</p>}
    {!error && usage?.budgets.length === 0 && <div className="workspace-guide-usage-budget"><div><span>No workspace limit set</span></div><div className="workspace-guide-usage-track" aria-hidden="true" /></div>}
    {!error && usage?.budgets.map(budget => {
      const percent = budget.limit > 0 ? Math.min(100, Math.round(budget.used / budget.limit * 100)) : 0;
      return <div className="workspace-guide-usage-budget" key={budget.period}>
        <div><span>{budget.period} limit · {resetLabel(budget.resets_at)}</span><strong>{percent}% used</strong></div>
        <progress aria-label={`${budget.period} usage limit`} max={budget.limit || 1} value={Math.min(budget.used, budget.limit)} />
        {budget.partial && <small>Some usage may be missing</small>}
      </div>;
    })}
  </section>;
}
