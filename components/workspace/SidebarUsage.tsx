"use client";

import { useEffect, useState } from "react";
import { workspaceRequest } from "./api";

type Budget = { period: string; limit: number; used: number; partial: boolean; resets_at: string };
type CostBudget = { period: string; limit_usd: number; used_usd: number; partial: boolean; resets_at: string };
type Usage = { models: { input_tokens: number | null; output_tokens: number | null; estimated_cost_usd: number | null }[]; budgets: Budget[]; cost_budgets?: CostBudget[] };
const number = new Intl.NumberFormat();
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 });

export default function SidebarUsage({ model }: { model: string }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const usage = await workspaceRequest<Usage>("usage", undefined, controller.signal);
        if (!controller.signal.aborted) { setUsage(usage); setError(""); }
      } catch (cause) {
        if (!controller.signal.aborted) setError((cause as Error).message);
      }
    }
    void refresh();
    const interval = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30_000);
    return () => { controller.abort(); window.clearInterval(interval); };
  }, []);

  return <section className="workspace-guide-usage" aria-label="Model usage limits">
    <div className="workspace-guide-usage-model"><span>Model</span><strong title={model}>{model}</strong></div>
    <strong>Usage and limits</strong>
    {error && <p role="status">Usage unavailable: {error}</p>}
    {!error && usage === null && <p role="status">Loading usage…</p>}
    {!error && usage && <div className="workspace-guide-usage-totals">
      <span>Tokens recorded</span><strong>{number.format(usage.models.reduce((sum, row) => sum + (row.input_tokens ?? 0) + (row.output_tokens ?? 0), 0))}</strong>
      <span>Estimated cost</span><strong>{usage.models.length && usage.models.every(row => row.estimated_cost_usd === null) ? "Unavailable" : dollars.format(usage.models.reduce((sum, row) => sum + (row.estimated_cost_usd ?? 0), 0))}</strong>
    </div>}
    {!error && usage?.budgets.length === 0 && <p>No token limit configured.</p>}
    {!error && usage?.budgets.map(budget => {
      const percent = budget.limit > 0 ? Math.min(100, Math.round(budget.used / budget.limit * 100)) : 0;
      return <div className="workspace-guide-usage-budget" key={budget.period}>
        <div><span>{budget.period} limit</span><span>{percent}% used</span></div>
        <small>Resets {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(budget.resets_at))}{budget.partial ? " · Some usage may be missing" : ""}</small>
        <progress aria-label={`${budget.period} token budget used`} max={budget.limit || 1} value={Math.min(budget.used, budget.limit)} />
      </div>;
    })}
    {!error && usage && !usage.cost_budgets && <p>Cost limits unavailable from this server.</p>}
    {!error && usage?.cost_budgets?.length === 0 && <p>No cost limit configured.</p>}
    {!error && usage?.cost_budgets?.map(budget => {
      const percent = budget.limit_usd > 0 ? Math.min(100, Math.round(budget.used_usd / budget.limit_usd * 100)) : 0;
      return <div className="workspace-guide-usage-budget" key={`cost-${budget.period}`}>
        <div><span>{budget.period} cost limit</span><span>{dollars.format(budget.used_usd)} / {dollars.format(budget.limit_usd)}</span></div>
        <small>Resets {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(budget.resets_at))}{budget.partial ? " · Some costs may be missing" : ""}</small>
        <progress aria-label={`${budget.period} cost budget used`} max={budget.limit_usd} value={Math.min(budget.used_usd, budget.limit_usd)} />
        <small>{percent}% used</small>
      </div>;
    })}
  </section>;
}
