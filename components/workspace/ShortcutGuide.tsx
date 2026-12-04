import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeftIcon, CaretDownIcon, CaretLeftIcon, CaretRightIcon, ChatsIcon, CheckIcon, CpuIcon, DeviceMobileIcon, FilePlusIcon, FilesIcon, GitBranchIcon, GitPullRequestIcon, GlobeIcon, LinkSimpleIcon, PictureInPictureIcon, TerminalWindowIcon } from "@phosphor-icons/react";
import gsap from "gsap";
import Image from "next/image";
import { AgentAvatar, type AgentShape } from "@/components/ui/AgentAvatar";
import { ReadcodeLogo } from "@/components/ui/ReadcodeLogo";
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

const agentProviders = {
  anthropic: { name: "Anthropic (Claude)", endpoint: "https://api.anthropic.com/v1", protocol: "anthropic", example: "claude-sonnet-5-5" },
  openai: { name: "OpenAI", endpoint: "https://api.openai.com/v1", protocol: "openai", example: "gpt-4o-mini" },
  gemini: { name: "Google Gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai", protocol: "openai", example: "gemini-3.8-flash" },
  groq: { name: "Groq", endpoint: "https://api.groq.com/openai/v1", protocol: "openai", example: "openai/gpt-oss-120b" },
  xai: { name: "xAI (Grok)", endpoint: "https://api.x.ai/v1", protocol: "openai", example: "grok-4.7" },
} as const;
type AgentProvider = keyof typeof agentProviders;

function AgentProviderIcon({ provider }: { provider: AgentProvider }) {
  const files: Partial<Record<AgentProvider, string>> = { anthropic: "claude-color.png", openai: "openai.png", gemini: "gemini-color.png", xai: "grok.png" };
  const file = files[provider];
  return <span className="workspace-agent-provider-mark" aria-hidden="true">{file ? <Image src={`/landing/providers/${file}`} alt="" width={17} height={17} /> : <CpuIcon size={17} weight="fill" />}</span>;
}

export function OwnAgentSetup({ onCreated }: { onCreated: (agent: Agent) => void }) {
  const [label, setLabel] = useState("");
  const [model, setModel] = useState<string>(agentProviders.anthropic.example);
  const [provider, setProvider] = useState<AgentProvider>("anthropic");
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const providerMenu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      if (providerMenu.current && !providerMenu.current.contains(event.target as Node)) providerMenu.current.removeAttribute("open");
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/workspace/agents", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: label.trim(), model: model.trim(), base_url: agentProviders[provider].endpoint, api_key: apiKey, protocol: agentProviders[provider].protocol }),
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
    <small>Choose your provider and model, then add your API key. We handle the connection settings.</small>
    <label>Agent name<input required maxLength={80} value={label} placeholder="My agent" onChange={event => setLabel(event.target.value)} /></label>
    <div className="workspace-agent-provider">
      <span className="workspace-profile-label" id="workspace-agent-provider-label">Provider</span>
      <details className="workspace-agent-provider-details" ref={providerMenu} onKeyDown={event => { if (event.key === "Escape") { providerMenu.current?.removeAttribute("open"); event.stopPropagation(); } }}>
        <summary className="workspace-agent-provider-trigger" aria-labelledby="workspace-agent-provider-label"><AgentProviderIcon provider={provider} /><span>{agentProviders[provider].name}</span><CaretDownIcon size={15} aria-hidden="true" /></summary>
        <div className="workspace-agent-provider-popup">{Object.entries(agentProviders).map(([id, item]) => <button type="button" className="workspace-agent-provider-item" aria-pressed={provider === id} key={id} onClick={() => { const selected = id as AgentProvider; setProvider(selected); setModel(agentProviders[selected].example); providerMenu.current?.removeAttribute("open"); }}><AgentProviderIcon provider={id as AgentProvider} /><span>{item.name}</span>{provider === id && <CheckIcon className="workspace-agent-provider-check" size={16} weight="bold" aria-hidden="true" />}</button>)}</div>
      </details>
    </div>
    <label>Model ID<input required maxLength={120} value={model} placeholder={`For example, ${agentProviders[provider].example}`} onChange={event => setModel(event.target.value)} /></label>
    {provider === "anthropic" && <div className="workspace-agent-model-choices" role="group" aria-label="Claude models"><button type="button" aria-pressed={model === "claude-sonnet-5-5"} onClick={() => setModel("claude-sonnet-5-5")}>Sonnet 5.5</button><button type="button" aria-pressed={model === "claude-haiku-5-5"} onClick={() => setModel("claude-haiku-5-5")}>Haiku 5.5</button></div>}
    <label>API key<input required type="password" maxLength={2048} autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} /></label>
    <small>Use a key from the selected provider&apos;s API console. Your key is encrypted when saved and is never shown again.</small>
    <button className="workspace-profile-save" disabled={saving}>{saving ? "Saving…" : "Save agent"}</button>
    {message && <small role="status">{message}</small>}
  </form>;
}

export default function ShortcutGuide({ open, onClose, onSelect, onBack, onOpenNotch, onOpenRepository, actions, active, hasProject, overview, children }: {
  open: boolean;
  active: ShortcutKey | null;
  onClose: () => void;
  onSelect: (key: ShortcutKey) => void;
  onBack: () => void;
  onOpenNotch: () => void;
  onOpenRepository: () => void;
  actions?: ReactNode;
  hasProject: boolean;
  overview?: ReactNode;
  children: ReactNode;
}) {
  const title = shortcuts.find(shortcut => shortcut.key === active)?.title ?? "Workspace shortcuts";
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const wasExpanded = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (open && active) heading.current?.focus({ preventScroll: true });
  }, [open, active]);
  useEffect(() => {
    if (!open) { setExpanded(false); setPinned(false); }
    else if (active) setExpanded(true);
  }, [open, active]);

  const showExpanded = Boolean(active) || expanded || pinned;

  useLayoutEffect(() => {
    const node = panel.current;
    if (!node || !open) return;
    const labels = node.querySelectorAll(".workspace-shortcuts-brand strong, .workspace-guide-section-heading, .workspace-guide-steps strong, .workspace-shortcuts-section-heading, .workspace-shortcut span");
    gsap.killTweensOf(node);
    gsap.killTweensOf(labels);
    if (active) {
      gsap.set(node, { clearProps: "width,paddingLeft,paddingRight" });
      wasExpanded.current = true;
      return;
    }
    const width = showExpanded ? Math.min(320, window.innerWidth - 18) : 68;
    const padding = showExpanded ? 18 : 11;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || wasExpanded.current === showExpanded) {
      gsap.set(node, { width, paddingLeft: padding, paddingRight: padding });
      gsap.set(labels, { autoAlpha: showExpanded ? 1 : 0 });
    } else {
      gsap.to(node, { width, paddingLeft: padding, paddingRight: padding, duration: 0.46, ease: "power3.inOut", overwrite: true });
      gsap.to(labels, { autoAlpha: showExpanded ? 1 : 0, duration: 0.46, ease: "power3.inOut", overwrite: true });
    }
    wasExpanded.current = showExpanded;
  }, [open, active, showExpanded]);

  useEffect(() => {
    if (!open || active) return;
    const resize = () => gsap.set(panel.current, { width: showExpanded ? Math.min(320, window.innerWidth - 18) : 68 });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [open, active, showExpanded]);

  return (
    <aside ref={panel} className="workspace-shortcuts-panel" id="workspace-shortcuts" hidden={!open} aria-label="Workspace shortcuts" data-active={Boolean(active)} data-expanded={showExpanded} onPointerEnter={event => { if (event.pointerType === "mouse") setExpanded(true); }} onPointerLeave={event => { if (event.pointerType === "mouse" && !pinned && !active) setExpanded(false); }} onFocusCapture={() => setExpanded(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget) && !pinned && !active) setExpanded(false); }} onKeyDown={event => {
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
          : <><span className="workspace-shortcuts-brand"><ReadcodeLogo width={36} height={36} /><strong>readcode</strong></span><button type="button" className="workspace-shortcuts-expand" aria-label={showExpanded ? "Collapse sidebar" : "Expand sidebar"} aria-expanded={showExpanded} title={showExpanded ? "Collapse sidebar" : "Expand sidebar"} onClick={() => { setPinned(!showExpanded); setExpanded(!showExpanded); }}>{showExpanded ? <CaretLeftIcon size={16} /> : <CaretRightIcon size={16} />}</button></>}
      </div>
      <div className="workspace-shortcuts-content">
        {overview && !active && <div className="workspace-shortcuts-overview">{overview}</div>}
        <div className="workspace-shortcuts-section-heading"><h2 id="workspace-shortcuts-title" ref={heading} tabIndex={-1}>{active ? title : "Tools"}</h2></div>
        {active ? children : <ul className="workspace-shortcuts-list" role="list">
          {actions && <li>{actions}</li>}
          <li><button type="button" className="workspace-shortcut" aria-label="Repository tools" title="Repository tools" disabled={!hasProject} onClick={onOpenRepository}><GitBranchIcon size={20} aria-hidden="true" /><span>Repository tools</span></button></li>
          {shortcuts.filter(({ key }) => key !== "F" && key !== "D").map(({ key, title, icon: Icon }) => (
            <li key={key}>
              <button type="button" className="workspace-shortcut" aria-label={title} title={title} disabled={!hasProject && (key === "F" || key === "D")} onClick={() => onSelect(key)}>
                <Icon size={20} aria-hidden="true" /><span>{title}</span>
              </button>
            </li>
          ))}
          <li><button type="button" className="workspace-shortcut" aria-label="Universal Notch" title="Universal Notch" onClick={onOpenNotch}><PictureInPictureIcon size={20} aria-hidden="true" /><span>Universal Notch</span></button></li>
        </ul>}
      </div>
    </aside>
  );
}
