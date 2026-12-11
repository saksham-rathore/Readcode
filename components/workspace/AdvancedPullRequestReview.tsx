import { useTransientText } from "./useTransientText";
import { useEffect, useId, useMemo, useState } from "react";
import { workspaceRequest } from "./api";
import SelectMenu from "./SelectMenu";

type ReviewFile = { path: string; patch: string; deleted: boolean };
type Comment = { id: number; author: string; body: string; path: string | null; line: number | null };
type Check = { id: number; name: string; status: string; retryable: boolean };
type Review = {
  head: string;
  files: ReviewFile[];
  comments: Comment[] | null;
  checks: Check[] | null;
  changes: { diff: string; whitespace: string | null; notice: string | null };
};
type Edit = { original: string; replacement: string };
type Proposal = { revision: string; suggestion: { comment: string; edit: Edit | null } };

export default function AdvancedPullRequestReview({ path, modelAvailable, github }: {
  path: string;
  modelAvailable: boolean;
  github: boolean;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [selection, setSelection] = useState("");
  const [prompt, setPrompt] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [comment, setComment] = useState("");
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState<string | null>("Loading review…");
  const [error, setError] = useTransientText();
  const [notice, setNotice] = useTransientText();
  const changedFileLabelId = useId();
  const selected = review?.files.find(file => file.path === selection) ?? review?.files.find(file => !file.deleted) ?? review?.files[0];
  const fileOptions = useMemo(
    () => (review?.files ?? []).map(file => ({ value: file.path, label: `${file.path}${file.deleted ? " (deleted)" : ""}` })),
    [review?.files],
  );

  async function refresh() {
    setReview(await workspaceRequest<Review>(path));
  }

  useEffect(() => {
    const controller = new AbortController();
    void workspaceRequest<Review>(path, undefined, controller.signal)
      .then(updated => { if (!controller.signal.aborted) setReview(updated); })
      .catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setPending(null); });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    const controller = new AbortController();
    void workspaceRequest<{ provider: string }[]>("git-connections", undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setConnected(items.some(item => item.provider === (github ? "github" : "gitlab"))); })
      .catch(() => {});
    return () => controller.abort();
  }, [github]);

  async function run(label: string, operation: () => Promise<void>) {
    setPending(label);
    setError("");
    setNotice("");
    try {
      await operation();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function requestReview() {
    if (!review || !selected) return;
    setProposal(null);
    const result = await workspaceRequest<Proposal>(path, { action: "review", head: review.head, path: selected.path, prompt });
    setProposal(result);
    setComment(result.suggestion.comment);
  }

  async function applyEdit() {
    if (!review || !selected || !proposal?.suggestion.edit) return;
    const changes = await workspaceRequest<Review["changes"]>(path, {
      action: "apply", head: review.head, path: selected.path, revision: proposal.revision, edit: proposal.suggestion.edit,
    });
    setReview({ ...review, changes });
    setProposal(null);
    setNotice("Edit applied to the review worktree.");
  }

  async function postComment() {
    if (!review) return;
    await workspaceRequest(path, { action: "comment", head: review.head, ...(token.trim() && { token: token.trim() }), body: comment.trim() });
    setComment("");
    setNotice("Review comment published.");
    await refresh();
  }

  async function retryCI(runId: number) {
    if (!review) return;
    await workspaceRequest(path, { action: "retry", head: review.head, ...(token.trim() && { token: token.trim() }), run_id: runId });
    setNotice("CI retry requested. Refresh to see its latest status.");
    await refresh();
  }

  return <section className="workspace-stack workspace-pr-review" aria-label="Advanced PR Review">
    <div className="workspace-inline">
      <h3>Advanced PR Review</h3>
      <button type="button" className="workspace-quiet" disabled={Boolean(pending)} onClick={() => void run("Refreshing review…", async () => {
        setProposal(null);
        await refresh();
      })}>Refresh review</button>
    </div>
    {error && <p role="alert" className="workspace-alert">{error}</p>}
    {(pending || notice) && <p role="status">{pending || notice}</p>}
    {review && <>
      <small className="workspace-muted">Published commit <code>{review.head.slice(0, 12)}</code></small>
      <div className="workspace-select-field">
        <span id={changedFileLabelId}>Changed file</span>
        <SelectMenu
          ariaLabelledBy={changedFileLabelId}
          menuLabel="Changed files"
          value={selected?.path ?? ""}
          placeholder="No changed files"
          options={fileOptions}
          disabled={Boolean(pending) || !selected}
          onChange={value => {
            setSelection(value);
            setProposal(null);
          }}
        />
      </div>
      {selected && <details open>
        <summary>Published diff</summary>
        <pre className="workspace-diff">{selected.patch || "The Git host did not provide a text patch for this file."}</pre>
      </details>}
      <form className="workspace-stack" onSubmit={event => { event.preventDefault(); void run("Agent reviewing file…", requestReview); }}>
        <label>Review focus (optional)
          <textarea value={prompt} onChange={event => setPrompt(event.target.value)} disabled={Boolean(pending)} maxLength={1500} rows={2} />
        </label>
        <button className="workspace-quiet" disabled={Boolean(pending) || !selected || selected.deleted || !modelAvailable}>Review file with agent</button>
        {!modelAvailable && <small className="workspace-muted">Choose a configured agent in this thread.</small>}
      </form>
      {proposal?.suggestion.edit && <div className="workspace-stack">
        <h4>Proposed replacement</h4>
        <div><small>Before</small><pre className="workspace-diff">{proposal.suggestion.edit.original}</pre></div>
        <div><small>After</small><pre className="workspace-diff">{proposal.suggestion.edit.replacement || "Remove this block"}</pre></div>
        <button type="button" className="workspace-quiet" disabled={Boolean(pending)} onClick={() => void run("Applying edit…", applyEdit)}>Apply to review worktree</button>
      </div>}
      <details open>
        <summary>Local Git diff</summary>
        {review.changes.notice ? <p>{review.changes.notice}</p> : <>
          {review.changes.diff ? <pre className="workspace-diff">{review.changes.diff}</pre> : <p>No local edits.</p>}
          {review.changes.whitespace !== null && <p>Git whitespace check {review.changes.whitespace ? "failed" : "passed"}.</p>}
          {review.changes.whitespace && <pre className="workspace-diff">{review.changes.whitespace}</pre>}
        </>}
      </details>
      {!connected && <label>{github ? "GitHub" : "GitLab"} access token for posting or retrying CI
        <input type="password" autoComplete="off" value={token} onChange={event => setToken(event.target.value)} maxLength={512} disabled={Boolean(pending)} />
      </label>}
      <details open>
        <summary>Review comments</summary>
        {review.comments === null ? <p>Comments are temporarily unavailable.</p> : review.comments.length === 0 ? <p>No review comments yet.</p> :
          review.comments.map((item, index) => <article className="workspace-pull" key={`${index}:${item.id}`}>
            <strong>{item.author}</strong>
            {item.path && <small>{item.path}{item.line && ` · line ${item.line}`}</small>}
            <p className="workspace-pr-comment">{item.body}</p>
          </article>)}
        <form className="workspace-stack" onSubmit={event => { event.preventDefault(); void run("Posting comment…", postComment); }}>
          <label>Review comment draft
            <textarea value={comment} onChange={event => setComment(event.target.value)} disabled={Boolean(pending)} maxLength={4000} rows={3} />
          </label>
          <button className="workspace-quiet" disabled={Boolean(pending) || !comment.trim() || (!connected && !token.trim())}>Post review comment</button>
        </form>
      </details>
      <details open>
        <summary>CI checks on the published commit</summary>
        {review.checks === null ? <p>CI checks are temporarily unavailable.</p> : review.checks.length === 0 ? <p>No CI checks reported for this commit.</p> :
          review.checks.map((check, index) => <div className="workspace-pull" key={`${index}:${check.id}`}>
            <strong>{check.name}</strong>
            <small>{check.status.replaceAll("_", " ")}</small>
            {check.retryable && <button type="button" className="workspace-quiet" disabled={Boolean(pending) || (!connected && !token.trim())}
              onClick={() => void run("Requesting CI retry…", () => retryCI(check.id))}>Retry CI</button>}
          </div>)}
      </details>
    </>}
  </section>;
}
