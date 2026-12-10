import { useTransientText } from "./useTransientText";
import { useEffect, useState, type FormEvent } from "react";
import { workspaceRequest, type History } from "./api";

export default function WorkspaceSideChat({ threadId, agentId, modelAvailable }: { threadId: string; agentId: string; modelAvailable: boolean }) {
  const [history, setHistory] = useState<History | null | undefined>();
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useTransientText();
  const [busy, setBusy] = useState(false);
  const path = `threads/${threadId}/side-chat`;

  useEffect(() => {
    if (!threadId) return;
    const controller = new AbortController();
    workspaceRequest<History | null>(path, undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setHistory(data); })
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [path, threadId]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim() || !threadId || busy || history === undefined || !modelAvailable) return;
    setBusy(true);
    setError("");
    try {
      const chat = history ?? await workspaceRequest<History>(path, { agent_id: agentId });
      if (chat.agent_id !== agentId) {
        await workspaceRequest(`threads/${chat.id}/task`, { agent_id: agentId, task_status: chat.task_status });
      }
      await workspaceRequest("chat", { conversation_id: chat.id, prompt: prompt.trim() });
      setPrompt("");
      setHistory(await workspaceRequest<History>(path));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!threadId) return <p>Select a thread to start a side chat.</p>;
  return (
    <div className="workspace-stack">
      {error && <p role="alert" className="workspace-alert">{error}</p>}
      {history === undefined && !error && <p role="status">Loading side chat…</p>}
      <div className="workspace-stack" aria-live="polite">
        {history?.messages.map(message => <article className="workspace-side-message" key={message.id}>
          <strong>{message.role === "user" ? "You" : "Readcode"}</strong>
          <p>{message.content}</p>
        </article>)}
      </div>
      <form className="workspace-stack" onSubmit={send}>
        <label>Message<textarea rows={3} value={prompt} disabled={busy} onChange={event => setPrompt(event.target.value)} maxLength={12000} /></label>
        {!modelAvailable && <p className="workspace-muted">Select a configured model to send messages.</p>}
        <button className="workspace-action" disabled={busy || !modelAvailable || history === undefined || !prompt.trim()}>
          {busy ? "Sending…" : "Send"}
        </button>
      </form>
    </div>
  );
}
