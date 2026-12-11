"use client";

import { useState } from "react";
import { CaretDownIcon, ClockIcon } from "@phosphor-icons/react";
import type { AgentEvent } from "./api";

function elapsedLabel(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

function eventLabel(event: AgentEvent) {
  const { kind, payload } = event;
  const name = typeof payload.name === "string" ? payload.name.replaceAll("_", " ") : "tool";
  const path = typeof payload.path === "string" ? ` · ${payload.path}` : "";
  if (kind === "model_started") return `Calling ${payload.model ?? "model"}`;
  if (kind === "model_finished") return "Model response received";
  if (kind === "tool_started") return `Running ${name}${path}`;
  if (kind === "tool_finished") return `${payload.success ? "Finished" : "Failed"} ${name}${path}`;
  if (kind === "file_changed") return `${payload.action ?? "Changed"} ${payload.path ?? "file"}`;
  if (kind === "plan") return "Plan updated";
  return kind.replaceAll("_", " ");
}

export function ResponseProgress({ active, elapsedMs, events = [] }: {
  active: boolean;
  elapsedMs: number;
  events?: AgentEvent[];
}) {
  const [open, setOpen] = useState(false);
  const latest = events.at(-1);

  return <details className="workspace-progress" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="workspace-progress-head">
      <span className="workspace-progress-title"><ClockIcon size={15} aria-hidden="true" />{active ? "Working" : "Worked"} for {elapsedLabel(elapsedMs)}{active && latest ? ` · ${eventLabel(latest)}` : ""}</span>
      <CaretDownIcon className="workspace-progress-chevron" size={14} aria-hidden="true" />
    </summary>
    <div className="workspace-progress-body" aria-live="polite">
      {events.length === 0 ? <p>Waiting for the model response.</p> : <ol className="workspace-progress-steps" aria-label="Agent activity">
        {events.map((event, index) => <li key={event.id ?? index} data-complete={event.kind !== "tool_started" || events.slice(index + 1).some(next => next.kind === "tool_finished" && next.payload.name === event.payload.name)}>
          <span className="workspace-progress-index" aria-hidden="true">{index + 1}</span>
          <span>{eventLabel(event)}
            {event.kind === "plan" && Array.isArray(event.payload.steps) && <ol>{event.payload.steps.map((step, position) => <li key={position}>{String((step as { title?: string }).title ?? "")} — {String((step as { status?: string }).status ?? "pending")}</li>)}</ol>}
            {event.kind === "tool_finished" && typeof event.payload.output === "string" && <details><summary>Command output</summary><pre>{event.payload.output}</pre></details>}
            {event.kind === "tool_finished" && typeof event.payload.error === "string" && <pre>{event.payload.error}</pre>}
            {event.kind === "file_changed" && typeof event.payload.diff === "string" && <details><summary>View diff</summary><pre>{event.payload.diff}{event.payload.truncated ? "\n… diff truncated" : ""}</pre></details>}
          </span>
        </li>)}
      </ol>}
    </div>
  </details>;
}
