"use client";

import { useEffect, useState, type FormEvent } from "react";
import { workspaceRequest, type Project } from "./api";

type Provider = "github" | "gitlab";
type Connection = { provider: Provider; account: string };
type Repository = { name: string; url: string; private: boolean };

export default function GitProviderSource({ provider, onCreated, onClose }: {
  provider: Provider;
  onCreated: (project: Project) => void;
  onClose: () => void;
}) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [token, setToken] = useState("");
  const [selected, setSelected] = useState<Repository | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = provider === "github" ? "GitHub" : "GitLab";

  useEffect(() => {
    const controller = new AbortController();
    void workspaceRequest<Connection[]>("git-connections", undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setConnection(items.find(item => item.provider === provider) ?? null); })
      .catch(reason => { if (!controller.signal.aborted) setError((reason as Error).message); });
    return () => controller.abort();
  }, [provider]);

  useEffect(() => {
    if (!connection) return;
    const controller = new AbortController();
    void workspaceRequest<Repository[]>(`git-repositories/${provider}`, undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setRepositories(items); })
      .catch(reason => { if (!controller.signal.aborted) setError((reason as Error).message); });
    return () => controller.abort();
  }, [connection, provider]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!connection) {
        const connected = await workspaceRequest<Connection>(`git-connections/${provider}`, { token: token.trim() });
        setToken("");
        setConnection(connected);
      } else if (selected) {
        const project = await workspaceRequest<Project>("project-sources", {
          source: "git", name: name.trim(), remote: selected.url,
        });
        onCreated(project);
        onClose();
      }
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await workspaceRequest(`git-connections/${provider}/disconnect`, {});
      setConnection(null);
      setRepositories([]);
      setSelected(null);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <form className="workspace-stack workspace-source-form" onSubmit={event => void submit(event)}>
    {connection ? <>
      <div className="workspace-inline"><span>Connected as {connection.account}</span>
        <button type="button" className="workspace-quiet" disabled={busy} onClick={() => void disconnect()}>Disconnect</button></div>
      <div className="workspace-stack" role="group" aria-label={`${label} repositories`}>
        {repositories.map(repository => <button key={repository.url} type="button" className="workspace-quiet"
          aria-pressed={selected?.url === repository.url} disabled={busy}
          onClick={() => { setSelected(repository); setName(repository.name.split("/").at(-1) ?? repository.name); }}>
          {repository.name}{repository.private ? " · Private" : ""}
        </button>)}
        {!repositories.length && <small className="workspace-muted">No repositories found for this account.</small>}
      </div>
      {selected && <label>Project name<input value={name} maxLength={120} required disabled={busy}
        onChange={event => setName(event.target.value)} /></label>}
    </> : <>
      <p>Connect {label} with a repository access token to browse private and public projects.</p>
      <label>{label} access token<input type="password" autoComplete="off" minLength={12} maxLength={2048} required
        value={token} disabled={busy} onChange={event => setToken(event.target.value)} /></label>
    </>}
    {error && <p className="workspace-alert" role="alert">{error}</p>}
    <button className="workspace-action" disabled={busy || (connection ? !selected || !name.trim() : token.trim().length < 12)}>
      {busy ? "Working…" : connection ? "Add repository" : `Connect ${label}`}
    </button>
  </form>;
}
