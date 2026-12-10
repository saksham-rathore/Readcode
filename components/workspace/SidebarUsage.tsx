"use client";

import { useTransientText } from "./useTransientText";

import { useEffect, useState } from "react";
import Image from "next/image";
import { CaretDownIcon, CubeIcon, GithubLogoIcon, RobotIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Agent } from "./api";

type TokenBudget = { period: string; limit: number; used: number; partial: boolean; resets_at: string };
type CostBudget = { period: string; limit_usd: number; used_usd: number; partial: boolean; resets_at: string };
type ModelTotal = {
  provider: string; model: string; requests: number;
  input_tokens: number | null; output_tokens: number | null; estimated_cost_usd: number | null;
  requests_with_tokens: number; priced_requests: number;
};
type Usage = { models: ModelTotal[]; budgets: TokenBudget[]; cost_budgets: CostBudget[] };

const number = new Intl.NumberFormat();
const dollars = (value: number) => value > 0 && value < 0.000001 ? "<$0.000001" : `$${value.toFixed(value > 0 && value < 0.01 ? 6 : 2)}`;
// First-party standard rates per million tokens: https://platform.claude.com/docs/en/about-claude/pricing
// Only used as an estimate when Readcode has no configured price for a completed request.
const standardRates: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.10, output: 0.50 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
};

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
  const [error, setError] = useTransientText();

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
    window.addEventListener("readcode:usage-updated", refresh);
    return () => { controller.abort(); window.clearInterval(interval); window.removeEventListener("readcode:usage-updated", refresh); };
  }, []);

  const exact = usage?.models.filter(item => item.model === agent?.model && item.provider === agent?.label) ?? [];
  const sameModel = usage?.models.filter(item => item.model === agent?.model) ?? [];
  const modelRows = exact.length ? exact : sameModel.length === 1 ? sameModel : [];
  const requests = modelRows.reduce((sum, item) => sum + item.requests, 0);
  const input = modelRows.reduce((sum, item) => sum + (item.input_tokens ?? 0), 0);
  const output = modelRows.reduce((sum, item) => sum + (item.output_tokens ?? 0), 0);
  const completeTokens = modelRows.every(item => item.requests_with_tokens === item.requests && item.input_tokens !== null && item.output_tokens !== null);
  const completeCost = modelRows.every(item => item.priced_requests === item.requests && item.estimated_cost_usd !== null);
  const standardRate = agent?.label.toLowerCase().includes("anthropic") ? standardRates[agent.model] : undefined;
  const standardEstimate = requests > 0 && completeTokens && modelRows.every(item => item.priced_requests === 0) && standardRate;
  const cost = requests === 0 ? 0 : completeCost ? modelRows.reduce((sum, item) => sum + (item.estimated_cost_usd ?? 0), 0) : standardEstimate ? (input * standardRate.input + output * standardRate.output) / 1_000_000 : null;
  const tokenText = requests === 0 ? "0" : completeTokens ? number.format(input + output) : "Unavailable";

  return <section className="workspace-guide-usage" aria-label="Model usage limits">
    <div className="workspace-guide-usage-heading"><strong>Model</strong><button type="button" onClick={onChangeModel} aria-label={`Change model, current model ${agent?.model ?? "none"}`}><span className="workspace-guide-usage-icon"><ModelIcon agent={agent} /></span><span title={agent?.model ?? "Choose a model"}>{agent?.model ?? "Choose a model"}</span><CaretDownIcon size={12} aria-hidden="true" /></button></div>
    <div className="workspace-guide-usage-title"><strong>Usage at a glance</strong><span>Selected model</span></div>
    {error && <p role="status">Usage unavailable: {error}</p>}
    {!error && usage === null && <p role="status">Loading usage…</p>}
    {!error && usage && <>
      <div className="workspace-guide-usage-stats">
        <div><span>Tokens</span><strong>{tokenText}</strong></div>
        <div><span>Estimated cost</span><strong>{cost === null ? "—" : dollars(cost)}</strong></div>
      </div>
      <p className="workspace-guide-usage-detail">{requests === 0 ? "No recorded requests yet" : completeTokens ? `${number.format(input)} input · ${number.format(output)} output` : "Some requests did not return token counts"}{standardEstimate ? " · Standard-rate estimate" : ""}</p>
      <div className="workspace-guide-usage-title workspace-guide-usage-limits"><strong>Workspace limits</strong></div>
    </>}
    {!error && usage && usage.budgets.length === 0 && usage.cost_budgets.length === 0 && <p className="workspace-guide-usage-empty">No Readcode budget configured. Provider account limits are not available through this model connection.{agent?.label.toLowerCase().includes("anthropic") && <> <a href="https://platform.claude.com/usage/limits" target="_blank" rel="noopener noreferrer">View Claude limits</a></>}</p>}
    {!error && usage?.budgets.map(budget => <div className="workspace-guide-usage-budget" key={budget.period}>
      <div><span>{budget.period} tokens · {resetLabel(budget.resets_at)}</span><strong>{number.format(budget.used)} / {number.format(budget.limit)}</strong></div>
      <progress aria-label={`${budget.period} token limit`} max={budget.limit || 1} value={Math.min(budget.used, budget.limit)} />
      {budget.partial && <small>Some usage may be missing</small>}
    </div>)}
    {!error && usage?.cost_budgets.map(budget => <div className="workspace-guide-usage-budget" key={`${budget.period}-cost`}>
      <div><span>{budget.period} cost · {resetLabel(budget.resets_at)}</span><strong>{dollars(budget.used_usd)} / {dollars(budget.limit_usd)}</strong></div>
      <progress aria-label={`${budget.period} cost limit`} max={budget.limit_usd} value={Math.min(budget.used_usd, budget.limit_usd)} />
      {budget.partial && <small>Some costs may be missing</small>}
    </div>)}
  </section>;
}
