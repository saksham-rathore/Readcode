"use client";

import { useTransientText } from "./useTransientText";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { GitBranchIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Project } from "./api";
import SelectMenu from "./SelectMenu";

type Worktree = { imported: boolean; ready: boolean; branch: string | null };
type FileContent = { path: string; content: string };
type Changes = { status: string; diff: string };
type Checkpoint = { id: string; title: string };
export type RepositoryTab = "files" | "changes" | "checkpoints";
const repositoryTabs: readonly RepositoryTab[] = ["files", "changes", "checkpoints"];

async function fetchReadyWorktreeData(thread: string, signal?: AbortSignal) {
  const [filesResult, diffResult, checkpointsResult] = await Promise.allSettled([
    workspaceRequest<string[]>(`${thread}/files`, undefined, signal),
    workspaceRequest<Changes>(`${thread}/diff`, undefined, signal),
    workspaceRequest<Checkpoint[]>(`${thread}/checkpoints`, undefined, signal),
  ]);
  if (signal?.aborted) return null;
  const failed = [filesResult, diffResult, checkpointsResult].find(
    (entry): entry is PromiseRejectedResult => entry.status === "rejected",
  );
  return {
    files: filesResult.status === "fulfilled" ? filesResult.value : null,
    diff: diffResult.status === "fulfilled" ? diffResult.value : null,
    checkpoints: checkpointsResult.status === "fulfilled" ? checkpointsResult.value : null,
    error: failed ? (failed.reason as Error).message : "",
  };
}

export default function RepositoryPanel({ project, threadId, refreshKey, onConnect, onAttach, tab, onTabChange }: {
  project: Project;
  threadId?: string;
  refreshKey?: number;
  onConnect: (project: Project) => void;
  onAttach: (file: FileContent) => void;
  tab: RepositoryTab;
  onTabChange: (tab: RepositoryTab) => void;
}) {
  const [worktree, setWorktree] = useState<Worktree>();
  const [files, setFiles] = useState<string[]>([]);
  const [filesLoaded, setFilesLoaded] = useState(false);
  const [file, setFile] = useState<FileContent>();
  const [original, setOriginal] = useState<string | null>(null);
  const [diff, setDiff] = useState<Changes>();
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [target, setTarget] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [published, setPublished] = useState<{ branch: string; url: string }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useTransientText();
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [diffAttempt, setDiffAttempt] = useState(0);
  const tabsRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const pillReadyRef = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const prevTabIndexRef = useRef<number | null>(null);
  const fileOptions = useMemo(() => files.map(path => ({ value: path, label: path })), [files]);
  const checkpointOptions = useMemo(
    () => checkpoints.map(item => ({ value: item.id, label: `${item.id.slice(0, 7)} · ${item.title}` })),
    [checkpoints],
  );
  const thread = `threads/${threadId}`;
  const repository = `projects/${project.id}/repository`;
  const statusPath = threadId ? `${thread}/worktree` : repository;

  function moveTabPill(animate: boolean) {
    const bar = tabsRef.current;
    const pill = pillRef.current;
    const selected = bar?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!pill || !selected) return;
    if (!animate) pill.style.transition = "none";
    pill.style.transform = `translateX(${selected.offsetLeft}px)`;
    pill.style.width = `${selected.offsetWidth}px`;
    if (!animate) {
      void pill.offsetWidth;
      pill.style.transition = "";
    }
  }

  useLayoutEffect(() => {
    if (!worktree?.ready) {
      pillReadyRef.current = false;
      prevTabIndexRef.current = null;
      return;
    }
    moveTabPill(pillReadyRef.current);
    pillReadyRef.current = true;
    const nextIndex = repositoryTabs.indexOf(tab);
    const prevIndex = prevTabIndexRef.current;
    prevTabIndexRef.current = nextIndex;
    const panel = panelRef.current;
    if (!panel || prevIndex === null || prevIndex === nextIndex) return;
    panel.dataset.slide = nextIndex > prevIndex ? "forward" : "backward";
  }, [tab, worktree?.ready]);

  useEffect(() => {
    if (!worktree?.ready) return;
    const bar = tabsRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => moveTabPill(false));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [worktree?.ready]);

  useEffect(() => {
    const controller = new AbortController();
    workspaceRequest<Worktree>(statusPath, undefined, controller.signal)
      .then(async result => {
        if (controller.signal.aborted) return;
        setWorktree(result);
        if (!result.ready) return;
        const snapshot = await fetchReadyWorktreeData(thread, controller.signal);
        if (!snapshot || controller.signal.aborted) return;
        if (snapshot.files) setFiles(snapshot.files);
        if (snapshot.diff) setDiff(snapshot.diff);
        if (snapshot.checkpoints) setCheckpoints(snapshot.checkpoints);
        setFilesLoaded(true);
        if (snapshot.error) setNotice(snapshot.error);
      })
      .catch((error: Error) => { if (!controller.signal.aborted) setNotice(error.message); });
    return () => controller.abort();
  }, [project.repository_url, statusPath, statusAttempt, thread, refreshKey]);

  useEffect(() => {
    if (!worktree?.ready || tab === "files") return;
    const controller = new AbortController();
    const load = tab === "changes"
      ? workspaceRequest<Changes>(`${thread}/diff`, undefined, controller.signal).then(data => {
        if (!controller.signal.aborted) setDiff(data);
      })
      : workspaceRequest<Checkpoint[]>(`${thread}/checkpoints`, undefined, controller.signal).then(data => {
        if (!controller.signal.aborted) setCheckpoints(data);
      });
    load.catch((error: Error) => { if (!controller.signal.aborted) setNotice(error.message); });
    return () => controller.abort();
  }, [diffAttempt, tab, thread, worktree?.ready]);

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try { await operation(); }
    catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  }

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const repository_url = String(new FormData(event.currentTarget).get("repository_url")).trim();
    if (!repository_url) return;
    void run(async () => onConnect(await workspaceRequest<Project>(repository, { repository_url })));
  }

  function clone() {
    void run(async () => {
      setWorktree(await workspaceRequest<Worktree>(`projects/${project.id}/clone`, { approved: true }));
    });
  }

  function openWorktree() {
    void run(async () => {
      const result = await workspaceRequest<Worktree>(`${thread}/worktree`, { approved: true });
      setWorktree(result);
      if (!result.ready) return;
      const snapshot = await fetchReadyWorktreeData(thread);
      if (!snapshot) return;
      if (snapshot.files) setFiles(snapshot.files);
      if (snapshot.diff) setDiff(snapshot.diff);
      if (snapshot.checkpoints) setCheckpoints(snapshot.checkpoints);
      setFilesLoaded(true);
      if (snapshot.error) setNotice(snapshot.error);
    });
  }

  function read(path: string) {
    if (!path) return;
    if (file && file.content !== (original ?? "") && !window.confirm("Discard the unsaved edit?")) return;
    void run(async () => {
      const result = await workspaceRequest<FileContent>(`${thread}/file?${new URLSearchParams({ path })}`);
      setFile(result);
      setOriginal(result.content);
    });
  }

  function createFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const path = String(new FormData(event.currentTarget).get("path")).trim();
    if (!path || (file && file.content !== (original ?? "") && !window.confirm("Discard the unsaved edit?"))) return;
    setFile({ path, content: "" });
    setOriginal(null);
    event.currentTarget.reset();
  }

  function saveFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    void run(async () => {
      await workspaceRequest(`${thread}/file`, { ...file, expected: original, approved: true });
      setOriginal(file.content);
      const [nextFiles, nextDiff] = await Promise.all([
        workspaceRequest<string[]>(`${thread}/files`),
        workspaceRequest<Changes>(`${thread}/diff`),
      ]);
      setFiles(nextFiles);
      setDiff(nextDiff);
      setNotice("File saved.");
    });
  }

  function saveCheckpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title")).trim();
    if (!title) return;
    void run(async () => {
      setCheckpoints(await workspaceRequest<Checkpoint[]>(`${thread}/checkpoints`, { title, approved: true }));
      form.reset();
      setNotice("Changes committed to this thread’s branch.");
    });
  }

  function restore() {
    if (!target || !window.confirm("Restore this checkpoint in the thread’s worktree?")) return;
    void run(async () => {
      setDiff(await workspaceRequest<Changes>(`${thread}/restore`, { commit: target, approved: true }));
      setFiles(await workspaceRequest<string[]>(`${thread}/files`));
      setFile(undefined);
      setOriginal(null);
      onTabChange("changes");
    });
  }

  function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!githubToken) return;
    void run(async () => {
      const result = await workspaceRequest<{ branch: string; url: string }>(`${thread}/publish`, { approved: true, github_token: githubToken });
      setGithubToken("");
      setPublished(result);
      setNotice(`Published ${result.branch} to GitHub.`);
    });
  }

  return (
    <aside className="workspace-repo" aria-label="Repository tools" aria-busy={busy}>
      <div className="workspace-repo-heading">
        <span className="workspace-repo-heading-icon"><GitBranchIcon size={18} aria-hidden="true" /></span>
        <div><h2 title={worktree?.branch ?? undefined}>{threadId ? "Worktree" : "Repository"}</h2></div>
      </div>
      {notice && <p className="workspace-repo-notice" role="status">{notice}</p>}
      {worktree && !worktree.imported && !project.repository_url && <form className="workspace-stack" onSubmit={connect}>
        <label>Public repository URL<input name="repository_url" type="url" maxLength={2048} placeholder="https://github.com/owner/repo" required /><small>GitHub, GitLab.com, or Codeberg over HTTPS</small></label>
        <button className="workspace-action" disabled={busy}>{busy ? "Connecting…" : "Connect repository"}</button>
      </form>}
      {project.repository_url && !worktree?.ready && <p className="workspace-muted workspace-repo-url">{project.repository_url}</p>}
      {!worktree && (notice
        ? <button className="workspace-quiet" onClick={() => { setNotice(""); setStatusAttempt(attempt => attempt + 1); }}>Retry connection</button>
        : <p className="workspace-muted" role="status">Checking repository…</p>)}
      {project.repository_url && worktree && !worktree.imported && <button className="workspace-action" disabled={busy} onClick={clone}>{busy ? "Cloning…" : "Clone repository"}</button>}
      {worktree?.imported && !threadId && <p className="workspace-muted">Repository ready. Open a thread to set up its worktree.</p>}
      {threadId && worktree?.imported && !worktree.ready && <button className="workspace-action" disabled={busy} onClick={openWorktree}>{busy ? "Opening…" : "Open thread worktree"}</button>}
      {worktree?.ready && <>
        <div className="workspace-repo-tabs" ref={tabsRef} role="group" aria-label="Worktree views">
          <span className="workspace-repo-tabs-pill" ref={pillRef} aria-hidden="true" />
          {repositoryTabs.map(value => <button key={value} type="button" aria-pressed={tab === value} disabled={busy} onClick={() => onTabChange(value)}>{value}</button>)}
        </div>
        <div className="workspace-repo-panel-stage">
          <div key={tab} ref={panelRef} className="workspace-repo-panel-frame">
            {tab === "files" && <div className="workspace-stack">
              <SelectMenu
                ariaLabel="Open file"
                menuLabel="Files"
                value={files.includes(file?.path ?? "") ? file?.path ?? "" : ""}
                placeholder={filesLoaded ? (fileOptions.length ? "Choose a file" : "No files yet") : "Loading files…"}
                options={fileOptions}
                disabled={busy}
                onChange={read}
              />
              <form className="workspace-inline" onSubmit={createFile}>
                <input name="path" aria-label="New file path" placeholder="New file path" maxLength={600} required />
                <button className="workspace-quiet" disabled={busy}>Create file</button>
              </form>
              {file && <form className="workspace-stack" onSubmit={saveFile}>
                <label>{file.path}<textarea className="workspace-editor" value={file.content} rows={12} maxLength={262144} disabled={busy} onChange={event => setFile({ ...file, content: event.target.value })} /></label>
                <div className="workspace-inline">
                  <button className="workspace-action" disabled={busy || file.content === original}>Save file</button>
                  <button type="button" className="workspace-quiet" disabled={busy || file.content.length > 10000} onClick={() => onAttach(file)}>Add to draft</button>
                </div>
              </form>}
            </div>}
            {tab === "changes" && <div className="workspace-stack workspace-repo-changes">
              <button className="workspace-quiet" disabled={busy} onClick={() => setDiffAttempt(attempt => attempt + 1)}>Refresh changes</button>
              {diff && (diff.status
                ? <ul className="workspace-repo-changed-files">{diff.status.split("\n").filter(Boolean).map((line, index) => {
                  const match = line.match(/^(.{2})\s(.+)$/);
                  const code = match?.[1].trim() ?? "";
                  const label = code === "??" ? "New" : code.includes("D") ? "Deleted" : code.includes("R") ? "Renamed" : "Changed";
                  return <li key={`${line}:${index}`}><span>{label}</span><code>{match?.[2] ?? line}</code></li>;
                })}</ul>
                : !diff.diff && <p className="workspace-muted">No changes yet.</p>)}
              {diff?.diff && <pre className="workspace-diff">{diff.diff}</pre>}
            </div>}
            {tab === "checkpoints" && <div className="workspace-checkpoints">
              <section className="workspace-repo-section">
                <h3>Create checkpoint</h3>
                <form className="workspace-inline" onSubmit={saveCheckpoint}>
                  <input aria-label="Commit message" name="title" placeholder="Describe your changes" maxLength={120} required />
                  <button className="workspace-action" disabled={busy}>Create</button>
                </form>
              </section>
              <section className="workspace-repo-section">
                <h3>Restore checkpoint</h3>
                <SelectMenu
                  ariaLabel="Choose a checkpoint"
                  menuLabel="Checkpoints"
                  value={target}
                  placeholder="Choose a checkpoint"
                  options={checkpointOptions}
                  disabled={busy}
                  onChange={setTarget}
                />
                <button className="workspace-quiet" disabled={busy || !target} onClick={restore}>Restore checkpoint</button>
              </section>
              {project.repository_url?.startsWith("https://github.com/") && <form className="workspace-repo-section" onSubmit={publish}>
                <h3>Publish to GitHub</h3>
                <input aria-label="GitHub token" type="password" autoComplete="off" value={githubToken} onChange={event => setGithubToken(event.target.value)} placeholder="Repository write token" minLength={10} maxLength={255} required />
                <small>The token is used for this push only and is not saved.</small>
                <button className="workspace-action" disabled={busy || !githubToken}>{busy ? "Publishing…" : "Push checkpoint"}</button>
              </form>}
              {published && <a href={published.url} target="_blank" rel="noopener noreferrer">View {published.branch} on GitHub</a>}
            </div>}
          </div>
        </div>
      </>}
    </aside>
  );
}
