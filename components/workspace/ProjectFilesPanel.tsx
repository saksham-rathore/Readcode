"use client";

import { useEffect, useState, type FormEvent } from "react";
import { FilesIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Project } from "./api";
import SelectMenu from "./SelectMenu";
import { useTransientText } from "./useTransientText";

type FolderStatus = { imported: boolean; ready: boolean };
type FileContent = { path: string; content: string };

export default function ProjectFilesPanel({ project, threadId, refreshKey, onAttach }: {
  project: Project;
  threadId?: string;
  refreshKey?: number;
  onAttach: (file: FileContent) => void;
}) {
  const [status, setStatus] = useState<FolderStatus>();
  const [files, setFiles] = useState<string[]>([]);
  const [file, setFile] = useState<FileContent>();
  const [original, setOriginal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useTransientText();
  const thread = `threads/${threadId}`;

  useEffect(() => {
    const controller = new AbortController();
    const path = threadId ? `${thread}/project-files` : `projects/${project.id}/repository`;
    void workspaceRequest<FolderStatus>(path, undefined, controller.signal)
      .then(async result => {
        if (controller.signal.aborted) return;
        if (threadId && result.imported && !result.ready) {
          result = await workspaceRequest<FolderStatus>(`${thread}/project-files`, { approved: true }, controller.signal);
        }
        if (controller.signal.aborted) return;
        setStatus(result);
        if (result.ready) setFiles(await workspaceRequest<string[]>(`${thread}/files`, undefined, controller.signal));
      })
      .catch(error => { if (!controller.signal.aborted) setNotice((error as Error).message); });
    return () => controller.abort();
  }, [project.id, threadId, thread, refreshKey, setNotice]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try { await action(); }
    catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  }

  function read(path: string) {
    void run(async () => {
      const result = await workspaceRequest<FileContent>(`${thread}/file?path=${encodeURIComponent(path)}`);
      setFile(result);
      setOriginal(result.content);
    });
  }

  function importRepository() {
    void run(async () => {
      await workspaceRequest<FolderStatus>(`projects/${project.id}/clone`, { approved: true });
      const result = threadId
        ? await workspaceRequest<FolderStatus>(`${thread}/project-files`, { approved: true })
        : await workspaceRequest<FolderStatus>(`projects/${project.id}/repository`);
      setStatus(result);
      if (result.ready) setFiles(await workspaceRequest<string[]>(`${thread}/files`));
      setNotice(threadId ? "Repository files imported." : "Repository files imported. Open a thread to edit them.");
    });
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const path = String(new FormData(form).get("path") ?? "").trim();
    if (!path) return;
    setFile({ path, content: "" });
    setOriginal(null);
    form.reset();
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    void run(async () => {
      const saved = await workspaceRequest<FileContent>(`${thread}/file`, {
        approved: true, path: file.path, content: file.content, expected: original,
      });
      setFile(saved);
      setOriginal(saved.content);
      setFiles(await workspaceRequest<string[]>(`${thread}/files`));
      setNotice("File saved.");
    });
  }

  function remove() {
    if (!file || original === null) return;
    void run(async () => {
      await workspaceRequest(`${thread}/file/delete`, { approved: true, path: file.path, expected: original });
      setFile(undefined);
      setOriginal(null);
      setFiles(await workspaceRequest<string[]>(`${thread}/files`));
      setNotice("File deleted.");
    });
  }

  return <aside className="workspace-repo" aria-label="Project files" aria-busy={busy}>
    <div className="workspace-repo-heading">
      <span className="workspace-repo-heading-icon"><FilesIcon size={18} aria-hidden="true" /></span>
      <div><h2>Project files</h2></div>
    </div>
    {notice && <p className="workspace-repo-notice" role="status">{notice}</p>}
    {!status && !notice && <p className="workspace-muted" role="status">Loading files…</p>}
    {status && !status.imported && (project.repository_url
      ? <button className="workspace-action" disabled={busy} onClick={importRepository}>Import repository files</button>
      : <p className="workspace-muted">Add a project source to view files.</p>)}
    {status?.imported && !threadId && <p className="workspace-muted">Open a thread to view and edit its files.</p>}
    {status?.ready && <div className="workspace-stack">
      <SelectMenu ariaLabel="Open file" menuLabel="Files" value={files.includes(file?.path ?? "") ? file?.path ?? "" : ""}
        placeholder={files.length ? "Choose a file" : "No files yet"} options={files.map(path => ({ value: path, label: path }))}
        disabled={busy} onChange={read} />
      <form className="workspace-inline" onSubmit={create}>
        <input name="path" aria-label="New file path" placeholder="New file path" maxLength={600} required />
        <button className="workspace-quiet" disabled={busy}>Create file</button>
      </form>
      {file && <form className="workspace-stack" onSubmit={save}>
        <label>{file.path}<textarea className="workspace-editor" value={file.content} rows={12} maxLength={262144}
          disabled={busy} onChange={event => setFile({ ...file, content: event.target.value })} /></label>
        <div className="workspace-inline">
          <button className="workspace-action" disabled={busy || file.content === original}>Save file</button>
          {original !== null && <button type="button" className="workspace-quiet" disabled={busy} onClick={remove}>Delete file</button>}
          <button type="button" className="workspace-quiet" disabled={busy || file.content.length > 10000} onClick={() => onAttach(file)}>Add to draft</button>
        </div>
      </form>}
    </div>}
  </aside>;
}
