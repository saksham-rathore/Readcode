import { useTransientText } from "./useTransientText";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";

const viewports = [
  { width: 360, label: "Small phone · 360 px" },
  { width: 390, label: "Phone · 390 px" },
  { width: 768, label: "Tablet · 768 px" },
] as const;

function ViewportPicker({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = viewports.find(item => item.width === width) ?? viewports[1];

  useEffect(() => {
    if (!open) return;
    options.current[Math.max(0, viewports.findIndex(item => item.width === width))]?.focus();
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, width]);

  function closeAndFocus() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div className="workspace-viewport-field">
      <span id="workspace-viewport-label">Viewport</span>
      <div className="workspace-project-picker workspace-viewport-picker" ref={picker} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
        <button ref={trigger} type="button" className="workspace-nav-project-select" aria-labelledby="workspace-viewport-label" aria-haspopup="menu" aria-expanded={open} aria-controls="workspace-viewport-menu" onClick={() => setOpen(value => !value)} onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); }
          if (event.key === "Escape" && open) { event.preventDefault(); setOpen(false); }
        }}>
          <span className="workspace-project-name">{selected.label}</span>
          <CaretDownIcon className="workspace-project-chevron" size={14} weight="bold" aria-hidden="true" />
        </button>
        <div id="workspace-viewport-menu" className="workspace-project-menu" role="menu" aria-label="Viewport" aria-hidden={!open}>
          {viewports.map((item, index) => (
            <button key={item.width} ref={element => { options.current[index] = element; }} type="button" role="menuitemradio" aria-checked={item.width === width} tabIndex={-1} onClick={() => { onChange(item.width); closeAndFocus(); }} onKeyDown={event => {
              if (event.key === "Escape") { event.preventDefault(); closeAndFocus(); }
              if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
                event.preventDefault();
                const next = event.key === "Home" ? 0 : event.key === "End" ? viewports.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + viewports.length) % viewports.length;
                options.current[next]?.focus();
              }
            }}>
              <span>{item.label}</span>
              {item.width === width && <CheckIcon size={15} weight="bold" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function WorkspacePreview({ device }: { device: boolean }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useTransientText();
  const [width, setWidth] = useState(390);

  function navigate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = String(new FormData(event.currentTarget).get("address")).trim();
    try {
      const localAddress = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(address);
      const target = new URL(/^https?:\/\//i.test(address) ? address : `${localAddress ? "http" : "https"}://${address}`);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
      if (target.username || target.password || (target.protocol !== "https:" && !(local && target.protocol === "http:"))) {
        throw new Error();
      }
      if (target.origin === window.location.origin) {
        setError("This is Readcode's URL. Start your project on another port, such as localhost:3001.");
        setUrl("");
        return;
      }
      setUrl(target.href);
      setError("");
    } catch {
      setError("Enter a running localhost URL or a deployed HTTPS site URL.");
    }
  }

  return (
    <div className="workspace-stack">
      <form className="workspace-stack" onSubmit={navigate}>
        <label>Preview URL<input name="address" type="text" inputMode="url" placeholder="localhost:3001 or https://your-site.com" maxLength={2048} required /><small>Start your local app first, or enter a deployed site URL.</small></label>
        {device && <ViewportPicker width={width} onChange={setWidth} />}
        <button className="workspace-action">Open preview</button>
      </form>
      {error && <p className="workspace-alert" role="alert">{error}</p>}
      {url && <>
        <a className="workspace-quiet" href={url} target="_blank" rel="noopener noreferrer">Open in new tab if the site blocks embedding</a>
        <div className="workspace-preview-frame">
          <iframe title={device ? "Responsive device preview" : "Browser preview"} src={url}
            sandbox="allow-scripts allow-forms allow-same-origin" referrerPolicy="no-referrer" style={{ width: device ? width : "100%" }} />
        </div>
      </>}
    </div>
  );
}
