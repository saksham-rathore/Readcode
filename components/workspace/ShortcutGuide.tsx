import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeftIcon, ChatsIcon, DeviceMobileIcon, FilePlusIcon, FilesIcon, GitPullRequestIcon, GlobeIcon, LinkSimpleIcon, TerminalWindowIcon, XIcon } from "@phosphor-icons/react";
import { AgentAvatar, type AgentShape } from "@/components/ui/AgentAvatar";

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

function ProfileSetup() {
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

export default function ShortcutGuide({ open, onClose, onSelect, onBack, active, hasProject, children }: {
  open: boolean;
  active: ShortcutKey | null;
  onClose: () => void;
  onSelect: (key: ShortcutKey) => void;
  onBack: () => void;
  hasProject: boolean;
  children: ReactNode;
}) {
  const title = shortcuts.find(shortcut => shortcut.key === active)?.title ?? "Workspace shortcuts";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) heading.current?.focus();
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
      <button type="button" className="workspace-icon workspace-shortcuts-close" aria-label="Close shortcuts" onClick={onClose}>
        <XIcon size={17} />
      </button>
      {active && <button type="button" className="workspace-icon workspace-shortcuts-back" aria-label="Back to shortcuts" onClick={onBack}><ArrowLeftIcon size={17} /></button>}
      <div className="workspace-shortcuts-content">
        {!active && <ProfileSetup />}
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
