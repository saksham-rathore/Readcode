"use client";

import { useTransientText } from "./useTransientText";

import { useEffect, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Agent } from "./api";

type TokenBudget = { period: string; limit: number; used: number; partial: boolean; resets_at: string };
type CostBudget = { period: string; limit_usd: number; used_usd: number; partial: boolean; resets_at: string };
type ModelTotal = {
  provider: string; model: string; requests: number;
  input_tokens: number | null; output_tokens: number | null; estimated_cost_usd: number | null;
  requests_with_tokens: number; priced_requests: number;
};
type ModelRate = { provider: string | null; model: string; input: number; output: number; source: string | null; long_context_after_tokens: number | null; long_context_input: number | null; long_context_output: number | null };
type Usage = { models: ModelTotal[]; budgets: TokenBudget[]; cost_budgets: CostBudget[]; prices?: ModelRate[] };

const number = new Intl.NumberFormat();
const dollars = (value: number) => value > 0 && value < 0.000001 ? "<$0.000001" : `$${value.toFixed(value > 0 && value < 0.01 ? 6 : 2)}`;
const pricingPages: Record<string, string> = {
  anthropic: "https://platform.claude.com/docs/en/about-claude/pricing",
  openai: "https://developers.openai.com/api/docs/pricing",
  gemini: "https://ai.google.dev/gemini-api/docs/pricing",
  groq: "https://console.groq.com/docs/models",
  xai: "https://docs.x.ai/developers/pricing",
};

function resetLabel(value: string) {
  const days = Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000));
  return days === 0 ? "Resets today" : `Resets in ${days} ${days === 1 ? "day" : "days"}`;
}

export default function SidebarUsage({ agent }: { agent?: Agent }) {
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
  }, [setError]);

  const exact = usage?.models.filter(item => item.model === agent?.model && item.provider === agent?.label) ?? [];
  const sameModel = usage?.models.filter(item => item.model === agent?.model) ?? [];
  const modelRows = exact.length ? exact : sameModel.length === 1 ? sameModel : [];
  const requests = modelRows.reduce((sum, item) => sum + item.requests, 0);
  const input = modelRows.reduce((sum, item) => sum + (item.input_tokens ?? 0), 0);
  const output = modelRows.reduce((sum, item) => sum + (item.output_tokens ?? 0), 0);
  const completeTokens = modelRows.every(item => item.requests_with_tokens === item.requests && item.input_tokens !== null && item.output_tokens !== null);
  const completeCost = modelRows.every(item => item.priced_requests === item.requests && item.estimated_cost_usd !== null);
  const rate = usage?.prices?.find(item => item.model === agent?.model && item.provider === agent?.provider)
    ?? usage?.prices?.find(item => item.model === agent?.model && item.provider === null);
  const standardEstimate = requests > 0 && completeTokens && modelRows.every(item => item.priced_requests === 0) && rate && !rate.long_context_after_tokens;
  const cost = requests === 0 ? 0 : completeCost ? modelRows.reduce((sum, item) => sum + (item.estimated_cost_usd ?? 0), 0) : standardEstimate ? (input * rate.input + output * rate.output) / 1_000_000 : null;
  const tokenText = requests === 0 ? "0" : completeTokens ? number.format(input + output) : "Unavailable";
  const pricingPage = (agent?.provider && pricingPages[agent.provider]) ?? rate?.source;
  const tokenBudget = usage?.budgets.find(budget => budget.period === "weekly") ?? usage?.budgets[0];
  const costBudget = tokenBudget ? undefined : (usage?.cost_budgets.find(budget => budget.period === "weekly") ?? usage?.cost_budgets[0]);
  const primaryBudget = tokenBudget ?? costBudget;
  const used = tokenBudget?.used ?? costBudget?.used_usd ?? 0;
  const limit = tokenBudget?.limit ?? costBudget?.limit_usd ?? 0;
  const percent = limit > 0 ? Math.round(used / limit * 100) : 0;

  return <section className="workspace-guide-usage workspace-usage-card" aria-label="Model usage">
    {error && <p className="workspace-usage-status" role="status">Usage unavailable: {error}</p>}
    {!error && usage === null && <p className="workspace-usage-status" role="status">Loading usage…</p>}
    {!error && usage && <>
      <div className="workspace-usage-summary">
        <div className="workspace-usage-summary-title"><strong>Usage</strong>{primaryBudget && <span>{percent}% used</span>}</div>
        <p>{primaryBudget ? `Workspace ${primaryBudget.period} ${tokenBudget ? "token" : "cost"} limit · ${resetLabel(primaryBudget.resets_at)}` : requests === 0 ? "No recorded requests yet" : `${number.format(requests)} ${requests === 1 ? "request" : "requests"} recorded`}</p>
        {primaryBudget && <progress aria-label={`${primaryBudget.period} ${tokenBudget ? "token" : "cost"} limit used`} max={100} value={Math.min(percent, 100)} />}
      </div>
      <div className="workspace-usage-metrics">
        <div><span>Tokens used</span><strong>{tokenText}</strong></div>
        <div><span>Estimated cost</span><strong>{cost === null ? "—" : dollars(cost)}</strong></div>
      </div>
      <details className="workspace-usage-details">
        <summary>Pricing and limits<CaretDownIcon size={14} aria-hidden="true" /></summary>
        <div className="workspace-usage-details-body">
          <div><strong>Token breakdown</strong><p>{requests === 0 ? "No recorded requests yet" : completeTokens ? `${number.format(input)} input · ${number.format(output)} output` : "Some requests did not return token counts"}{standardEstimate ? " · Standard-rate estimate" : ""}</p></div>
          <div><strong>Price per 1M tokens</strong><p>{rate ? `$${rate.input} input · $${rate.output} output` : "Rate unavailable for this model"}</p>{rate?.long_context_after_tokens && <p>Over {number.format(rate.long_context_after_tokens)} prompt tokens: ${rate.long_context_input} input · ${rate.long_context_output} output</p>}{pricingPage && <a href={pricingPage} target="_blank" rel="noopener noreferrer">Official pricing</a>}</div>
          <div><strong>Workspace limits</strong>{usage.budgets.length === 0 && usage.cost_budgets.length === 0 ? <p>No Readcode budget configured. Provider account limits are unavailable here.{agent?.provider === "anthropic" && <> <a href="https://platform.claude.com/usage/limits" target="_blank" rel="noopener noreferrer">View Claude limits</a></>}</p> : <>
            {usage.budgets.map(budget => <p key={budget.period}>{budget.period} tokens: {number.format(budget.used)} / {number.format(budget.limit)} · {resetLabel(budget.resets_at)}{budget.partial ? " · Some usage may be missing" : ""}</p>)}
            {usage.cost_budgets.map(budget => <p key={`${budget.period}-cost`}>{budget.period} cost: {dollars(budget.used_usd)} / {dollars(budget.limit_usd)} · {resetLabel(budget.resets_at)}{budget.partial ? " · Some costs may be missing" : ""}</p>)}
          </>}</div>
        </div>
      </details>
    </>}
  </section>;
}
