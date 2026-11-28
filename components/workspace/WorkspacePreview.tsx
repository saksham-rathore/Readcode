import { useState, type FormEvent } from "react";

export default function WorkspacePreview({ device }: { device: boolean }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [width, setWidth] = useState(390);

  function navigate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = String(new FormData(event.currentTarget).get("address")).trim();
    try {
      const target = new URL(address);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
      if (target.username || target.password || (target.protocol !== "https:" && !(local && target.protocol === "http:"))) {
        throw new Error();
      }
      setUrl(target.href);
      setError("");
    } catch {
      setError("Enter an HTTPS URL or an HTTP localhost URL.");
    }
  }

  return (
    <div className="workspace-stack">
      <form className="workspace-stack" onSubmit={navigate}>
        <label>Preview URL<input name="address" type="url" placeholder="https://example.com" maxLength={2048} required /></label>
        {device && <label>Viewport<select value={width} onChange={event => setWidth(Number(event.target.value))}>
          <option value={360}>Small phone · 360 px</option>
          <option value={390}>Phone · 390 px</option>
          <option value={768}>Tablet · 768 px</option>
        </select></label>}
        <button className="workspace-action">Open preview</button>
      </form>
      {error && <p className="workspace-alert" role="alert">{error}</p>}
      {url && <>
        <a className="workspace-quiet" href={url} target="_blank" rel="noopener noreferrer">Open in new tab</a>
        <div className="workspace-preview-frame">
          <iframe title={device ? "Responsive device preview" : "Browser preview"} src={url}
            sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" style={{ width: device ? width : "100%" }} />
        </div>
      </>}
    </div>
  );
}
