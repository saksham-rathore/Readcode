export type Project = { id: string; name: string; repository_url: string | null };
export type TaskStatus = "open" | "in_progress" | "done";
export type Agent = { id: string; label: string; model: string; available: boolean; access?: "included" | "plan_required" | "setup_required" | "personal"; provider?: string | null };
export type Thread = { id: string; project_id: string; title: string; agent_id: string; avatar: import("@/components/ui/AgentAvatar").AgentShape; preview: string; preview_role: string | null; task_status: TaskStatus; updated_at: string };
export type Message = { id: string; role: string; content: string; created_at: string };
export type History = Thread & { messages: Message[] };
export type AgentExecution = { id: string; state: string; reset_at: string | null; snoozed: boolean; reason: string };
export type AgentEvent = { id?: number; kind: string; payload: Record<string, unknown>; created_at?: string };
export type AgentEventBatch = { execution: AgentExecution | null; events: AgentEvent[] };
export type WorkspaceActivity = {
  id: string;
  project_id: string;
  project: string;
  thread_id: string | null;
  agent_id: string | null;
  kind: "agent" | "review" | "suggestion" | "terminal" | "approval";
  label: string;
  status: string;
  started_at: string;
};

export async function workspaceRequest<T>(path: string, data?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/workspace/${path}`, {
    ...(data && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    signal,
  });
  if (response.status === 401) {
    window.location.replace("/sign-in");
    throw new Error("Sign in to continue.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.message ?? "Could not complete this request.");
  return result as T;
}

export async function streamWorkspaceChat(data: { conversation_id: string; prompt: string; github_token?: string; attachments?: { name: string; mime_type: string; data: string }[] }, onDelta: (text: string) => void, signal?: AbortSignal, onUsageLimit?: (execution: AgentExecution) => void, onEvent?: (event: AgentEvent) => void, onExecution?: (id: string) => void): Promise<void> {
  const response = await fetch("/api/workspace/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
  if (response.status === 401) {
    window.location.replace("/sign-in");
    throw new Error("Sign in to continue.");
  }
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.message ?? "Could not start the model response.");
  }
  if (!response.body) throw new Error("The model response could not be streamed.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  let complete = false;
  function handleLine(line: string) {
    if (!line.trim()) return;
    const event = JSON.parse(line) as { type: string; text?: string; message?: string; event?: AgentEvent } & AgentExecution;
    if (event.type === "delta" && typeof event.text === "string") onDelta(event.text);
    if (event.type === "agent_event" && event.event) onEvent?.(event.event);
    if (event.type === "execution" && event.id) onExecution?.(event.id);
    if (event.type === "error") throw new Error(event.message || "The model response stopped.");
    if (event.type === "usage_limit") { onUsageLimit?.(event); complete = true; }
    if (event.type === "done") complete = true;
  }
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffered += decoder.decode(value, { stream: !done });
      let lineEnd = buffered.indexOf("\n");
      while (lineEnd !== -1) {
        handleLine(buffered.slice(0, lineEnd));
        buffered = buffered.slice(lineEnd + 1);
        lineEnd = buffered.indexOf("\n");
      }
      if (done) break;
    }
    if (buffered.trim()) handleLine(buffered);
    if (!complete) throw new Error("The model response ended before it was saved. Try again.");
  } finally {
    void reader.cancel().catch(() => {});
  }
}
