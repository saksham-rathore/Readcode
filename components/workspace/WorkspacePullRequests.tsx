import { useTransientText } from "./useTransientText";
import { useEffect, useState } from "react";
import { workspaceRequest } from "./api";
import AdvancedPullRequestReview from "./AdvancedPullRequestReview";

type PullRequest = { number: number; title: string; state: string; url: string; head?: string | null; description?: string };

export default function WorkspacePullRequests({ projectId, threadId, linked, modelAvailable }: {
  projectId: string;
  threadId: string;
  linked: boolean;
  modelAvailable: boolean;
}) {
  const [items, setItems] = useState<PullRequest[] | null>(null);
  const [linkedNumbers, setLinkedNumbers] = useState<number[]>([]);
  const [error, setError] = useTransientText();
  const [pending, setPending] = useState<number | null>(null);
  const [reviewNumber, setReviewNumber] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [branch, setBranch] = useState("");
  const [targetBranch, setTargetBranch] = useState("");
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const threadPath = threadId ? `threads/${threadId}/pull-requests` : "";
  const path = linked ? threadPath : projectId ? `projects/${projectId}/pull-requests` : "";

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const links = threadPath ? workspaceRequest<PullRequest[]>(threadPath, undefined, signal) : Promise.resolve([]);
    Promise.all([linked ? links : workspaceRequest<PullRequest[]>(path, undefined, signal), links])
      .then(([pulls, currentLinks]) => {
        if (signal.aborted) return;
        setItems(pulls);
        setLinkedNumbers(currentLinks.map(pull => pull.number));
      })
      .catch((error: Error) => { if (!signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [linked, path, threadPath, refreshKey]);

  useEffect(() => {
    if (!threadId || !projectId || linked) return;
    const controller = new AbortController();
    void workspaceRequest<{ current: string }>(`threads/${threadId}/git-branches`, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setBranch(result.current); }).catch(() => {});
    void workspaceRequest<string[]>(`projects/${projectId}/git-branches`, undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) { setRemoteBranches(items); setTargetBranch(items[0] ?? ""); } }).catch(() => {});
    return () => controller.abort();
  }, [threadId, projectId, linked]);

  async function createRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating || !branch || !targetBranch || !newTitle.trim()) return;
    setCreating(true);
    setError("");
    try {
      await workspaceRequest(`${threadPath.replace(/\/pull-requests$/, "")}/git-requests`, {
        target_branch: targetBranch, title: newTitle.trim(), description: newDescription, approved: true,
      });
      setNewTitle(""); setNewDescription(""); setRefreshKey(value => value + 1);
    } catch (reason) { setError((reason as Error).message); }
    finally { setCreating(false); }
  }

  async function suggestDescription() {
    if (!threadId || creating) return;
    setCreating(true); setError("");
    try {
      const result = await workspaceRequest<{ text: string }>(`threads/${threadId}/git-suggest`, { kind: "request" });
      const [title, ...body] = result.text.split("\n");
      setNewTitle(title.slice(0, 200)); setNewDescription(body.join("\n").trim());
    } catch (reason) { setError((reason as Error).message); }
    finally { setCreating(false); }
  }

  async function manage(item: PullRequest, action: "save" | "close" | "reopen" | "merge") {
    if (pending !== null) return;
    if (action === "merge" && !window.confirm(`Merge #${item.number}?`)) return;
    setPending(item.number); setError("");
    try {
      const base = `projects/${projectId}/pull-requests/${item.number}`;
      if (action === "merge") {
        if (!item.head) throw new Error("Refresh this request to get its current commit before merging.");
        await workspaceRequest(`${base}/merge`, { head: item.head, approved: true });
      } else {
        await workspaceRequest(`${base}/manage`, action === "save"
          ? { title: editTitle.trim(), description: editDescription, approved: true }
          : { state: action === "close" ? "closed" : "open", approved: true });
      }
      setEditing(null); setRefreshKey(value => value + 1);
    } catch (reason) { setError((reason as Error).message); }
    finally { setPending(null); }
  }

  async function changeLink(number: number, add: boolean) {
    if (!threadPath || pending !== null) return;
    setPending(number);
    setError("");
    try {
      await workspaceRequest(threadPath, { number, linked: add });
      setLinkedNumbers(numbers => add ? [...numbers, number] : numbers.filter(item => item !== number));
      if (linked && !add) setItems(current => current?.filter(item => item.number !== number) ?? null);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(null);
    }
  }

  if (!path) return <p>{linked ? "Select a thread to see its linked pull requests." : "Select a project first."}</p>;
  return (
    <div className="workspace-stack">
      {!linked && threadId && <form className="workspace-stack" onSubmit={event => void createRequest(event)}>
        <h3>Create pull or merge request</h3>
        <small className="workspace-muted">Push <code>{branch || "your thread branch"}</code> before creating a request.</small>
        {remoteBranches.length > 0 && <label>Target branch<select value={targetBranch} onChange={event => setTargetBranch(event.target.value)} disabled={creating}>
          {remoteBranches.map(name => <option key={name} value={name}>{name}</option>)}
        </select></label>}
        <label>Title<input maxLength={200} value={newTitle} onChange={event => setNewTitle(event.target.value)} disabled={creating} /></label>
        <label>Description<textarea rows={4} maxLength={20000} value={newDescription} onChange={event => setNewDescription(event.target.value)} disabled={creating} /></label>
        <div className="workspace-inline"><button className="workspace-quiet" type="button" disabled={creating || !modelAvailable} onClick={() => void suggestDescription()}>Suggest with AI</button>
          <button className="workspace-action" disabled={creating || !branch || !targetBranch || !newTitle.trim()}>Create request</button></div>
      </form>}
      {error && <p className="workspace-alert" role="alert">{error}</p>}
      {items === null && !error && <p role="status">Loading pull requests…</p>}
      {items?.length === 0 && <p>{linked ? "No pull requests are linked to this thread." : "No pull requests found."}</p>}
      {items?.map(item => {
        const isLinked = linkedNumbers.includes(item.number);
        return <article className="workspace-pull" key={item.number}>
          <a href={item.url} target="_blank" rel="noopener noreferrer">#{item.number} {item.title} ↗</a>
          {!linked && <small>{item.state}</small>}
          {!linked && <div className="workspace-inline">
            <button type="button" className="workspace-quiet" disabled={pending !== null} onClick={() => {
              setEditing(editing === item.number ? null : item.number); setEditTitle(item.title); setEditDescription(item.description ?? "");
            }}>{editing === item.number ? "Cancel edit" : "Edit"}</button>
            {item.state === "open" ? <button type="button" className="workspace-quiet" disabled={pending !== null} onClick={() => void manage(item, "close")}>Close</button>
              : item.state === "closed" && <button type="button" className="workspace-quiet" disabled={pending !== null} onClick={() => void manage(item, "reopen")}>Reopen</button>}
            {item.state === "open" && <button type="button" className="workspace-action" disabled={pending !== null || !item.head} onClick={() => void manage(item, "merge")}>Merge</button>}
          </div>}
          {editing === item.number && <form className="workspace-stack" onSubmit={event => { event.preventDefault(); void manage(item, "save"); }}>
            <label>Title<input value={editTitle} maxLength={200} onChange={event => setEditTitle(event.target.value)} /></label>
            <label>Description<textarea value={editDescription} maxLength={20000} rows={3} onChange={event => setEditDescription(event.target.value)} /></label>
            <button className="workspace-quiet" disabled={pending !== null || !editTitle.trim()}>Save request</button>
          </form>}
          {threadPath && <button type="button" className="workspace-quiet" aria-expanded={reviewNumber === item.number}
            onClick={() => setReviewNumber(reviewNumber === item.number ? null : item.number)}>
            {reviewNumber === item.number ? "Close review" : "Advanced PR Review"}
          </button>}
          {threadPath && <button type="button" className="workspace-quiet" disabled={pending !== null}
            onClick={() => void changeLink(item.number, !isLinked)}>{isLinked ? "Unlink from thread" : "Link to thread"}</button>}
          {reviewNumber === item.number && <AdvancedPullRequestReview path={`${threadPath}/${item.number}/review`}
            modelAvailable={modelAvailable} github={new URL(item.url).hostname === "github.com"} />}
        </article>;
      })}
    </div>
  );
}
