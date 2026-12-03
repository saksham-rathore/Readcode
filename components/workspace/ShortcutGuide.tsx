import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeftIcon, ChatsIcon, DeviceMobileIcon, FilePlusIcon, FilesIcon, GitPullRequestIcon, GlobeIcon, LinkSimpleIcon, PictureInPictureIcon, TerminalWindowIcon, XIcon } from "@phosphor-icons/react";
import { AgentAvatar, type AgentShape } from "@/components/ui/AgentAvatar";
import type { Agent } from "./api";

const avatars: { value: string; shape: AgentShape; label: string }[] = [
  { value: "clover", shape: "clover", label: "Clover" },
  { value: "ghost", shape: "ghost", label: "Ghost" },
  { value: "flower", shape: "flower", label: "Flower" },
  { value: "mech", shape: "mech", label: "Mech" },
  { value: "square", shape: "square", label: "Square" },
  { value: "cat", shape: "orange", label: "Cat" },
  { value: "hexagon", shape: "hexagon", label: "Hexagon" },
  { value: "star", shape: "star", label: "Star" },
];

export function ProfileSetup() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("clover");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/account", { signal: controller.signal }).then(response => response.json()).then(data => {
      if (controller.signal.aborted || !data.account) return;
      setEmail(data.account.email);
      setName(data.account.display_name ?? "");
      setAvatar(avatars.some(option => option.value === data.account.avatar) ? data.account.avatar : "clover");
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load your profile."); });
    return () => controller.abort();
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: name.trim(), avatar }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Could not save your profile.");
      setName(data.account.display_name);
      setSaved(true);
    } catch (cause) { setError((cause as Error).message); }
    finally { setSaving(false); }
  }
  const shape = avatars.find(option => option.value === avatar)?.shape ?? "clover";
  return <form className="workspace-profile" onSubmit={save}>
    <div className="workspace-profile-heading">
      <span className="workspace-profile-avatar"><AgentAvatar type={shape} size={48} /></span>
      <span><strong>{name.trim() || "Set up your profile"}</strong><small>{email}</small></span>
    </div>
    <label htmlFor="workspace-profile-name">Profile name</label>
    <input id="workspace-profile-name" value={name} maxLength={60} required placeholder="Your name" onChange={event => { setName(event.target.value); setSaved(false); }} />
    <span className="workspace-profile-label">Choose an avatar</span>
    <div className="workspace-profile-options" role="group" aria-label="Choose an avatar">
      {avatars.map(option => <button type="button" key={option.value} aria-label={option.label} aria-pressed={avatar === option.value} onClick={() => { setAvatar(option.value); setSaved(false); }}><AgentAvatar type={option.shape} size={27} /></button>)}
    </div>
    <button className="workspace-profile-save" disabled={saving || !name.trim()}>{saving ? "Saving…" : "Save profile"}</button>
    {saved && <small role="status">Profile saved.</small>}
    {error && <small className="workspace-profile-error" role="alert">{error}</small>}
  </form>;
}

const shortcuts = [
  { key: "B", title: "Browser", icon: GlobeIcon },
  { key: "T", title: "Terminal", icon: TerminalWindowIcon },
  { key: "F", title: "Files", icon: FilesIcon },
  { key: "D", title: "Diff", icon: FilePlusIcon },
  { key: "P", title: "Pull Requests", icon: GitPullRequestIcon },
  { key: "L", title: "Linked Pull Requests", icon: LinkSimpleIcon },
  { key: "M", title: "Device", icon: DeviceMobileIcon },
  { key: "S", title: "Side Chat", icon: ChatsIcon },
] as const;

export type ShortcutKey = (typeof shortcuts)[number]["key"];

export function OwnAgentSetup({ onCreated }: { onCreated: (agent: Agent) => void }) {
  const [label, setLabel] = useState("");
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [protocol, setProtocol] = useState<"openai" | "anthropic">("openai");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/workspace/agents", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: label.trim(), model: model.trim(), base_url: baseUrl.trim(), api_key: apiKey, protocol }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Could not save your agent.");
      setApiKey("");
      setMessage("Agent saved. It is now available in the model picker.");
      onCreated(data as Agent);
    } catch (cause) { setMessage((cause as Error).message); }
    finally { setSaving(false); }
  }

  return <form className="workspace-profile workspace-agent-setup" onSubmit={save}>
    <strong>Set up your own agent</strong>
    <small>Connect a model with your API key. Your key is stored encrypted and is never shown again.</small>
    <label>Agent name<input required maxLength={80} value={label} placeholder="My agent" onChange={event => setLabel(event.target.value)} /></label>
    <label>Model ID<input required maxLength={120} value={model} placeholder="Your model ID" onChange={event => setModel(event.target.value)} /></label>
    <label>API endpoint<input required type="url" maxLength={2048} value={baseUrl} placeholder="https://api.example.com/v1" onChange={event => setBaseUrl(event.target.value)} /></label>
    <label>Protocol<select value={protocol} onChange={event => setProtocol(event.target.value as "openai" | "anthropic")}><option value="openai">OpenAI compatible</option><option value="anthropic">Anthropic Messages</option></select></label>
    <label>API key<input required type="password" maxLength={2048} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} /></label>
    <button className="workspace-profile-save" disabled={saving}>{saving ? "Saving…" : "Save agent"}</button>
    {message && <small role="status">{message}</small>}
  </form>;
}

export default function ShortcutGuide({ open, onClose, onSelect, onBack, onOpenNotch, active, hasProject, overview, children }: {
  open: boolean;
  active: ShortcutKey | null;
  onClose: () => void;
  onSelect: (key: ShortcutKey) => void;
  onBack: () => void;
  onOpenNotch: () => void;
  hasProject: boolean;
  overview?: ReactNode;
  children: ReactNode;
}) {
  const title = shortcuts.find(shortcut => shortcut.key === active)?.title ?? "Workspace shortcuts";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open, active]);

  return (
    <aside className="workspace-shortcuts-panel" id="workspace-shortcuts" hidden={!open} aria-labelledby="workspace-shortcuts-title" data-active={Boolean(active)} onKeyDown={event => {
      if (event.key === "Escape") {
        if (active) onBack();
        else onClose();
      }
      if (active || (event.target instanceof HTMLElement && event.target.closest(".workspace-profile")) || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const match = shortcuts.find(shortcut => shortcut.key === event.key.toUpperCase());
      if (match && (hasProject || (match.key !== "F" && match.key !== "D"))) {
        event.preventDefault();
        onSelect(match.key);
      }
    }}>
      <div className="workspace-shortcuts-toolbar">
        {active
          ? <button type="button" className="workspace-icon workspace-shortcuts-back" aria-label="Back to shortcuts" onClick={onBack}><ArrowLeftIcon size={17} /></button>
          : <button type="button" className="workspace-shortcuts-notch" onClick={onOpenNotch} title="Open Universal Notch"><PictureInPictureIcon size={16} aria-hidden="true" /><span>Open Notch</span></button>}
        <button type="button" className="workspace-icon workspace-shortcuts-close" aria-label="Close shortcuts" onClick={onClose}><XIcon size={17} /></button>
      </div>
      <div className="workspace-shortcuts-content">
        {overview && !active && <div className="workspace-shortcuts-overview">{overview}</div>}
        <h2 id="workspace-shortcuts-title" ref={heading} tabIndex={-1}>{title}</h2>
        {active ? children : <ul className="workspace-shortcuts-list" role="list">
          {shortcuts.map(({ key, title, icon: Icon }) => (
            <li key={key}>
              <button type="button" className="workspace-shortcut" disabled={!hasProject && (key === "F" || key === "D")} onClick={() => onSelect(key)}>
                <Icon size={17} aria-hidden="true" /><span>{title}</span><kbd>{key}</kbd>
              </button>
            </li>
          ))}
        </ul>}
      </div>
    </aside>
  );
}
