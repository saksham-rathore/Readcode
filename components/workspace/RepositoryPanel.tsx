"use client";

import { useTransientText } from "./useTransientText";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { GitBranchIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Project } from "./api";
import SelectMenu from "./SelectMenu";

type Worktree = { imported: boolean; ready: boolean; branch: string | null };
type FileContent = { path: string; content: string };
type Changes = { status: string; diff: string; staged_diff?: string; unstaged_diff?: string; entries?: { status: string; path: string; previous: string | null }[] };
type Checkpoint = { id: string; title: string };
type Branches = { current: string; local: string[] };
type Connection = { provider: string; account: string };
export type RepositoryTab = "files" | "changes" | "checkpoints" | "branches";
const repositoryTabs: readonly RepositoryTab[] = ["files", "changes", "checkpoints", "branches"];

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
  const [gitToken, setGitToken] = useState("");
  const [connections, setConnections] = useState<Connection[]>([]);
  const [branches, setBranches] = useState<Branches>();
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [branchName, setBranchName] = useState("");
  const [branchSource, setBranchSource] = useState("");
  const [commitTitle, setCommitTitle] = useState("");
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
  const provider = project.repository_url?.startsWith("https://github.com/") ? "github" : project.repository_url?.startsWith("https://gitlab.com/") ? "gitlab" : null;
  const connected = connections.some(item => item.provider === provider);

  useEffect(() => {
    const controller = new AbortController();
    void workspaceRequest<Connection[]>("git-connections", undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setConnections(items); })
      .catch(() => {});
    return () => controller.abort();
  }, [provider]);

  useEffect(() => {
    if (!worktree?.ready || tab !== "branches") return;
    const controller = new AbortController();
    void workspaceRequest<Branches>(`${thread}/git-branches`, undefined, controller.signal)
      .then(item => { if (!controller.signal.aborted) setBranches(item); })
      .catch(reason => { if (!controller.signal.aborted) setNotice((reason as Error).message); });
    if (provider) void workspaceRequest<string[]>(`projects/${project.id}/git-branches`, undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) { setRemoteBranches(items); setBranchSource(current => current || items[0] || ""); } })
      .catch(() => {});
    return () => controller.abort();
  }, [worktree?.ready, tab, thread, provider, project.id]);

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
    if (!worktree?.ready || (tab !== "changes" && tab !== "checkpoints")) return;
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

  function deleteFile() {
    if (!file || original === null || !window.confirm(`Delete ${file.path}?`)) return;
    const path = file.path;
    void run(async () => {
      await workspaceRequest(`${thread}/file/delete`, { path, expected: original, approved: true });
      setFile(undefined);
      setOriginal(null);
      const [nextFiles, nextDiff] = await Promise.all([
        workspaceRequest<string[]>(`${thread}/files`),
        workspaceRequest<Changes>(`${thread}/diff`),
      ]);
      setFiles(nextFiles);
      setDiff(nextDiff);
      setNotice("File deleted.");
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

  function stage(path: string, staged: boolean) {
    void run(async () => {
      setDiff(await workspaceRequest<Changes>(`${thread}/git-stage`, { path, staged, approved: true }));
    });
  }

  function commitStaged(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!commitTitle.trim()) return;
    void run(async () => {
      setCheckpoints(await workspaceRequest<Checkpoint[]>(`${thread}/git-commit`, { title: commitTitle.trim(), approved: true }));
      setDiff(await workspaceRequest<Changes>(`${thread}/diff`));
      setCommitTitle("");
      setNotice("Staged changes committed.");
    });
  }

  function suggestCommit() {
    void run(async () => {
      const result = await workspaceRequest<{ text: string }>(`${thread}/git-suggest`, { kind: "commit" });
      setCommitTitle(result.text.split("\n")[0].slice(0, 120));
    });
  }

  function changeBranch(name: string, source?: string) {
    void run(async () => {
      const result = await workspaceRequest<Branches>(`${thread}/git-branch`, { name, source, approved: true });
      setBranches(result);
      setWorktree(current => current ? { ...current, branch: result.current } : current);
      setDiff(await workspaceRequest<Changes>(`${thread}/diff`));
    });
  }

  function pull() {
    if (!branchSource) return;
    void run(async () => {
      setWorktree(await workspaceRequest<Worktree>(`${thread}/git-pull`, { source: branchSource, approved: true }));
      setDiff(await workspaceRequest<Changes>(`${thread}/diff`));
      setNotice(`Pulled ${branchSource}.`);
    });
  }

  function deleteBranch(branch: string) {
    if (!window.confirm(`Delete local branch ${branch}?`)) return;
    void run(async () => {
      setBranches(await workspaceRequest<Branches>(`${thread}/git-branch-delete`, {
        name: branch.slice(`readcode/${threadId}-`.length), approved: true,
      }));
    });
  }

  function connectGit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!provider || !gitToken.trim()) return;
    void run(async () => {
      const connection = await workspaceRequest<Connection>(`git-connections/${provider}`, { token: gitToken.trim() });
      setConnections(items => [...items.filter(item => item.provider !== provider), connection]);
      setGitToken("");
      setNotice(`${provider === "github" ? "GitHub" : "GitLab"} connected.`);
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
    if (!githubToken && !connected) return;
    void run(async () => {
      const result = await workspaceRequest<{ branch: string; url: string }>(`${thread}/publish`, { approved: true, ...(githubToken && { github_token: githubToken }) });
      setGithubToken("");
      setPublished(result);
      setNotice(`Published ${result.branch}.`);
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
      {provider && !connected && <form className="workspace-repo-section" onSubmit={connectGit}>
        <h3>Connect {provider === "github" ? "GitHub" : "GitLab"}</h3>
        <input aria-label="Git account token" type="password" autoComplete="off" value={gitToken} onChange={event => setGitToken(event.target.value)} placeholder="Repository access token" minLength={12} maxLength={2048} required />
        <button className="workspace-quiet" disabled={busy || gitToken.trim().length < 12}>Connect account</button>
      </form>}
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
                  {original !== null && <button type="button" className="workspace-quiet" disabled={busy} onClick={deleteFile}>Delete file</button>}
                  <button type="button" className="workspace-quiet" disabled={busy || file.content.length > 10000} onClick={() => onAttach(file)}>Add to draft</button>
                </div>
              </form>}
            </div>}
            {tab === "changes" && <div className="workspace-stack workspace-repo-changes">
              <button className="workspace-quiet" disabled={busy} onClick={() => setDiffAttempt(attempt => attempt + 1)}>Refresh changes</button>
              {diff && (diff.entries?.length || diff.status
                ? <ul className="workspace-repo-changed-files">{(diff.entries ?? diff.status.split("\n").filter(Boolean).map(line => ({ status: line.slice(0, 2), path: line.slice(3), previous: null }))).map((entry, index) => {
                  const code = entry.status.trim();
                  const label = code === "??" ? "New" : code.includes("D") ? "Deleted" : code.includes("R") ? "Renamed" : "Changed";
                  const isStaged = entry.status[0] !== " " && entry.status[0] !== "?";
                  return <li key={`${entry.path}:${index}`}><span>{label}</span><code>{entry.previous ? `${entry.previous} → ` : ""}{entry.path}</code>
                    <button type="button" className="workspace-quiet" disabled={busy} onClick={() => stage(entry.path, !isStaged)}>{isStaged ? "Unstage" : "Stage"}</button>
                    {isStaged && entry.status[1] !== " " && <button type="button" className="workspace-quiet" disabled={busy} onClick={() => stage(entry.path, true)}>Stage latest</button>}</li>;
                })}</ul>
                : !diff.diff && <p className="workspace-muted">No changes yet.</p>)}
              {diff?.staged_diff && <details open><summary>Staged diff</summary><pre className="workspace-diff">{diff.staged_diff}</pre></details>}
              {diff?.unstaged_diff && <details><summary>Unstaged diff</summary><pre className="workspace-diff">{diff.unstaged_diff}</pre></details>}
              {diff?.diff && !diff.staged_diff && !diff.unstaged_diff && <pre className="workspace-diff">{diff.diff}</pre>}
            </div>}
            {tab === "checkpoints" && <div className="workspace-checkpoints">
              <section className="workspace-repo-section">
                <h3>Commit staged changes</h3>
                <form className="workspace-stack" onSubmit={commitStaged}>
                  <input aria-label="Staged commit message" placeholder="Commit message" value={commitTitle} maxLength={120}
                    onChange={event => setCommitTitle(event.target.value)} />
                  <div className="workspace-inline"><button type="button" className="workspace-quiet" disabled={busy} onClick={suggestCommit}>Suggest message</button>
                    <button className="workspace-action" disabled={busy || !commitTitle.trim()}>Commit staged</button></div>
                </form>
              </section>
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
              {provider && <form className="workspace-repo-section" onSubmit={publish}>
                <h3>Push to {provider === "github" ? "GitHub" : "GitLab"}</h3>
                {!connected && <input aria-label="Git host token for this push" type="password" autoComplete="off" value={githubToken} onChange={event => setGithubToken(event.target.value)} placeholder="Repository write token" minLength={10} maxLength={512} />}
                <button className="workspace-action" disabled={busy || (!connected && !githubToken)}>{busy ? "Pushing…" : "Push branch"}</button>
              </form>}
              {published && <a href={published.url} target="_blank" rel="noopener noreferrer">View {published.branch}</a>}
            </div>}
            {tab === "branches" && <div className="workspace-stack">
              <p className="workspace-muted">Current branch: <code>{branches?.current ?? worktree.branch}</code></p>
              {branches?.local.map(branch => <div className="workspace-inline" key={branch}>
                <button type="button" className="workspace-quiet" disabled={busy || branch === branches.current}
                  onClick={() => changeBranch(branch === `readcode/${threadId}` ? "__thread__" : branch.slice(`readcode/${threadId}-`.length))}>{branch}</button>
                {branch !== `readcode/${threadId}` && branch !== branches.current && <button type="button" className="workspace-quiet"
                  disabled={busy} onClick={() => deleteBranch(branch)}>Delete</button>}
              </div>)}
              {remoteBranches.length > 0 && <>
                <SelectMenu ariaLabel="Remote branch" menuLabel="Remote branches" value={branchSource} placeholder="Choose remote branch"
                  options={remoteBranches.map(branch => ({ value: branch, label: branch }))} disabled={busy} onChange={setBranchSource} />
                <form className="workspace-inline" onSubmit={event => { event.preventDefault(); if (branchName.trim()) changeBranch(branchName.trim(), branchSource); }}>
                  <input aria-label="New branch name" placeholder="New thread branch" maxLength={64} value={branchName}
                    onChange={event => setBranchName(event.target.value)} />
                  <button className="workspace-quiet" disabled={busy || !branchName.trim() || !branchSource}>Create branch</button>
                </form>
                <button className="workspace-quiet" type="button" disabled={busy || !branchSource} onClick={pull}>Pull updates (fast forward)</button>
              </>}
              {!remoteBranches.length && provider && <p className="workspace-muted">Connect your Git account to browse remote branches.</p>}
            </div>}
          </div>
        </div>
      </>}
    </aside>
  );
}
