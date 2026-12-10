import { useTransientText } from "./useTransientText";
import { useState, type FormEvent } from "react";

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
        {device && <label>Viewport<select value={width} onChange={event => setWidth(Number(event.target.value))}>
          <option value={360}>Small phone · 360 px</option>
          <option value={390}>Phone · 390 px</option>
          <option value={768}>Tablet · 768 px</option>
        </select></label>}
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
