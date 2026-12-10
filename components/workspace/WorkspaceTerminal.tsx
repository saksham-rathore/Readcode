import { useTransientText } from "./useTransientText";
import { useEffect, useRef, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { workspaceRequest } from "./api";

export default function WorkspaceTerminal({ open, projectId, threadId, onClose }: {
  open: boolean;
  projectId: string;
  threadId: string;
  onClose: () => void;
}) {
  const [output, setOutput] = useState("");
  const [error, setError] = useTransientText();
  const [running, setRunning] = useState(false);
  const request = useRef<AbortController | null>(null);
  const canRun = Boolean(projectId && threadId);

  useEffect(() => () => request.current?.abort(), []);

  async function runGit() {
    if (!canRun || running) return;
    const controller = new AbortController();
    request.current = controller;
    setRunning(true);
    setOutput("");
    setError("");
    try {
      const result = await workspaceRequest<{ output: string }>(
        `projects/${projectId}/actions`, { action: "terminal", thread_id: threadId }, controller.signal,
      );
      if (!controller.signal.aborted) setOutput(result.output);
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }

  return (
    <section className="workspace-terminal" id="workspace-terminal" aria-labelledby="workspace-terminal-title" hidden={!open}>
      <header className="workspace-terminal-bar">
        <h2 id="workspace-terminal-title">Terminal</h2>
        <button className="workspace-quiet" type="button" disabled={!canRun || running} onClick={() => void runGit()}>
          Run Git status and log
        </button>
        <button className="workspace-icon" type="button" aria-label="Collapse terminal" title="Collapse terminal" onClick={onClose}>
          <CaretDownIcon size={16} />
        </button>
      </header>
      <div className="workspace-terminal-output">
        {!canRun && <p>Select a thread with an open worktree.</p>}
        {running && <p role="status">Running Git commands…</p>}
        {error && <p className="workspace-alert" role="alert">{error}</p>}
        {output && <pre tabIndex={0} aria-label="Git command output">{output}</pre>}
      </div>
    </section>
  );
}
