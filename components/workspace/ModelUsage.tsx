import { useTransientText } from "./useTransientText";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Tabs } from "@base-ui/react/tabs";
import { ArrowClockwiseIcon, ChartBarIcon, XIcon } from "@phosphor-icons/react";
import { workspaceRequest } from "./api";

type ModelTotals = {
  provider: string;
  model: string;
  requests: number;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_cost_usd: number | null;
  requests_with_tokens: number;
  priced_requests: number;
};

type TokenBudget = {
  period: string;
  limit: number;
  used: number;
  partial: boolean;
  resets_at: string;
};
type Usage = { models: ModelTotals[]; budgets: TokenBudget[] };

const number = new Intl.NumberFormat();
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});
const resetTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function costLabel(value: number | null) {
  if (value === null) return "Unavailable";
  return value > 0 && value < 0.000001 ? "<$0.000001" : dollars.format(value);
}

function BudgetCard({ budget }: { budget: TokenBudget }) {
  const remaining = Math.max(0, budget.limit - budget.used);
  return (
    <li className="workspace-usage-budget">
      <div>
        <strong>{budget.period}</strong>
        <span>
          {number.format(remaining)}{" "}
          {budget.partial ? "or fewer tokens left" : "tokens left"}
        </span>
      </div>
      <progress
        aria-label={`${budget.period} token budget used`}
        max={budget.limit}
        value={Math.min(budget.used, budget.limit)}
      />
      <div>
        <span>
          {number.format(budget.used)} of {number.format(budget.limit)} recorded
        </span>
        <span>Resets {resetTime.format(new Date(budget.resets_at))}</span>
      </div>
      {budget.partial && <small>Some requests are missing token counts.</small>}
    </li>
  );
}

export default function ModelUsage({
  portal,
}: {
  portal: RefObject<HTMLElement | null>;
}) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useTransientText();
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function refresh() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const result = await workspaceRequest<Usage>(
        "usage",
        undefined,
        controller.signal,
      );
      if (!controller.signal.aborted) setUsage(result);
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (open) void refresh();
        else request.current?.abort();
      }}
    >
      <Dialog.Trigger
        className="workspace-footer-button"
        title="Model usage and limits"
      >
        <ChartBarIcon size={17} aria-hidden="true" /> Usage
      </Dialog.Trigger>
      <Dialog.Portal container={portal}>
        <Dialog.Backdrop className="workspace-source-backdrop" />
        <Dialog.Popup className="workspace-source-popup workspace-usage-popup">
          <div className="workspace-source-top">
            <Dialog.Title>Model usage</Dialog.Title>
            <button
              type="button"
              className="workspace-icon workspace-usage-refresh"
              aria-label="Refresh usage"
              title="Refresh usage"
              onClick={() => void refresh()}
            >
              <ArrowClockwiseIcon size={17} />
            </button>
            <Dialog.Close className="workspace-icon" aria-label="Close usage">
              <XIcon size={17} />
            </Dialog.Close>
          </div>
          <div className="workspace-usage-body" aria-busy={loading}>
            {loading && (
              <p className="workspace-muted" role="status">
                Loading usage…
              </p>
            )}
            {error && (
              <p className="workspace-alert" role="alert">
                {error}
              </p>
            )}
            {usage && (
              <Tabs.Root defaultValue="tokens">
                <Tabs.List
                  className="workspace-usage-tabs"
                  aria-label="Usage views"
                >
                  <Tabs.Tab value="tokens">Tokens</Tabs.Tab>
                  <Tabs.Tab value="cost">Cost</Tabs.Tab>
                  <Tabs.Tab value="limits">Limits</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="tokens">
                  <p className="workspace-usage-caption">
                    All recorded workspace usage for your account.
                  </p>
                  {usage.models.length ? (
                    <table
                      className="workspace-usage-table"
                      aria-label="Tokens by model"
                    >
                      <thead>
                        <tr>
                          <th scope="col">Model</th>
                          <th scope="col">Input</th>
                          <th scope="col">Output</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usage.models.map((row) => (
                          <tr key={JSON.stringify([row.provider, row.model])}>
                            <th scope="row">
                              {row.model}
                              <small>
                                {row.provider} · {number.format(row.requests)}{" "}
                                {row.requests === 1 ? "request" : "requests"}
                              </small>
                              {row.requests_with_tokens < row.requests && (
                                <small>Some token counts are unavailable</small>
                              )}
                            </th>
                            <td>
                              {row.input_tokens === null
                                ? "—"
                                : number.format(row.input_tokens)}
                            </td>
                            <td>
                              {row.output_tokens === null
                                ? "—"
                                : number.format(row.output_tokens)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="workspace-usage-empty">
                      Send a message to start recording model usage.
                    </p>
                  )}
                </Tabs.Panel>
                <Tabs.Panel value="cost">
                  <p className="workspace-usage-caption">
                    Estimates in USD use the input and output rates configured
                    when each request was recorded.
                  </p>
                  {usage.models.length ? (
                    <table
                      className="workspace-usage-table"
                      aria-label="Estimated cost by model"
                    >
                      <thead>
                        <tr>
                          <th scope="col">Model</th>
                          <th scope="col">Estimated cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usage.models.map((row) => (
                          <tr key={JSON.stringify([row.provider, row.model])}>
                            <th scope="row">
                              {row.model}
                              <small>
                                {row.provider} ·{" "}
                                {number.format(row.priced_requests)} of{" "}
                                {number.format(row.requests)} priced
                              </small>
                            </th>
                            <td>{costLabel(row.estimated_cost_usd)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="workspace-usage-empty">
                      No model usage recorded yet.
                    </p>
                  )}
                </Tabs.Panel>
                <Tabs.Panel value="limits">
                  {usage.budgets.length ? (
                    <>
                      <p className="workspace-usage-caption">
                        Workspace token budgets are for tracking. Provider
                        quotas apply to the shared API keys.
                      </p>
                      <ul className="workspace-usage-budgets">
                        {usage.budgets.map((budget) => (
                          <BudgetCard key={budget.period} budget={budget} />
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="workspace-usage-empty">
                      No workspace token budgets are configured. Provider quotas
                      apply to the shared API keys.
                    </p>
                  )}
                </Tabs.Panel>
              </Tabs.Root>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
