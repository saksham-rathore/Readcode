"use client";

import { useState } from "react";
import { CaretDownIcon, CheckIcon, ClockIcon } from "@phosphor-icons/react";
import { ReasoningStream } from "./ReasoningStream";
import { ThinkingStates } from "./ThinkingStates";

function elapsedLabel(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

export function ResponseProgress({ active, writing, elapsedMs, content }: {
  active: boolean;
  writing: boolean;
  elapsedMs: number;
  content?: string;
}) {
  const [open, setOpen] = useState(false);
  const steps = [
    { label: "Request started", complete: true },
    { label: "Response received", complete: !active || writing },
    { label: "Saved to this thread", complete: !active },
  ];

  return <details className="workspace-progress" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="workspace-progress-head">
      <span className="workspace-progress-title"><ClockIcon size={15} aria-hidden="true" />{active ? "Working" : "Worked"} for {elapsedLabel(elapsedMs)}</span>
      <CaretDownIcon className="workspace-progress-chevron" size={14} aria-hidden="true" />
    </summary>
    <div className="workspace-progress-body">
      {active && <div className="workspace-progress-step"><ThinkingStates writing={writing} /></div>}
      <ol className="workspace-progress-steps" aria-label="Response progress">
        {steps.map((step, index) => <li key={step.label} data-complete={step.complete}>
          <span className="workspace-progress-index" aria-hidden="true">{step.complete ? <CheckIcon size={11} weight="bold" /> : index + 1}</span>
          <span>{step.label}</span>
        </li>)}
      </ol>
      {active && writing && open && <ReasoningStream content={content ?? ""} />}
    </div>
  </details>;
}
