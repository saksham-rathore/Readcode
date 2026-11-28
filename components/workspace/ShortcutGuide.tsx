import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeftIcon, ChatsIcon, DeviceMobileIcon, FilePlusIcon, FilesIcon, GitPullRequestIcon, GlobeIcon, LinkSimpleIcon, TerminalWindowIcon, XIcon } from "@phosphor-icons/react";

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
      if (active || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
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
