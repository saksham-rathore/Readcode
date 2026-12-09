"use client";

import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { ArrowUpIcon, MicrophoneIcon, PaperclipIcon, StopIcon, XIcon } from "@phosphor-icons/react";
import { workspaceRequest, type Agent, type Project } from "./api";
import { ScheduleDatePicker, SchedulePicker } from "./SchedulePicker";
import ModelPicker from "./ModelPicker";

type Schedule = {
  id: string; project_id: string; prompt: string; run_at: string | null;
  attachment_names: string[];
  timezone: string; recurrence: string; status: string; last_run_id: string | null; last_result: string | null;
  created_at: string;
};
type Run = { id: string; state: string; thread_id: string | null; result: string | null; attempts: number };
type Notice = { id: string; kind: string; text: string; created_at: string };
type SpeechRecognitionLike = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };

export default function ScheduledTasks({ projects, agents, selectedProject, selectedAgent, prompt, openRequest, onOpenThread, onManageAgents, onRefreshAgents, portal }: {
  projects: Project[]; agents: Agent[]; selectedProject: string; selectedAgent: string;
  prompt: string; openRequest: number; onOpenThread: (projectId: string, threadId: string) => void;
  portal: RefObject<HTMLElement | null>;
  onManageAgents: () => void;
  onRefreshAgents: () => void;
}) {
  const submitting = useRef(false);
  const pickerArea = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const [listening, setListening] = useState(false);
  const [attachedName, setAttachedName] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);
  const [removeStoredImage, setRemoveStoredImage] = useState(false);
  useEffect(() => () => recognition.current?.stop(), []);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Schedule[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [runs, setRuns] = useState<Record<string, Run[]>>({});
  const [text, setText] = useState(prompt);
  const [projectId, setProjectId] = useState(selectedProject);
  const [agentId, setAgentId] = useState(selectedAgent);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [zone, setZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [repeat, setRepeat] = useState("once");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [failureNotice, setFailureNotice] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [seenRequest, setSeenRequest] = useState(openRequest);
  if (openRequest !== seenRequest) {
    setSeenRequest(openRequest);
    if (openRequest) {
      setText(prompt);
      setImage(null);
      setImagePreview("");
      setRemoveStoredImage(false);
      setAttachedName("");
      setProjectId(selectedProject);
      setAgentId(selectedAgent);
      setShowHistory(true);
      setOpen(true);
    }
  }
  function changeOpen(value: boolean) {
    if (submitting.current) return;
    setOpen(value);
    if (!value) { setError(""); setSuccess(""); setEditingId(""); }
  }
  async function refresh() {
    const [tasks, notifications] = await Promise.all([
      workspaceRequest<Schedule[]>("schedules"), workspaceRequest<Notice[]>("notifications"),
    ]);
    setItems(tasks); setNotices(notifications);
  }
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => { void refresh().catch(error => setError(error.message)); }, 0);
    const interval = window.setInterval(() => { void refresh().catch(() => {}); }, 10000);
    return () => { window.clearTimeout(timer); window.clearInterval(interval); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const closeOtherPickers = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const active = target instanceof Element ? target.closest("details") : null;
      pickerArea.current?.querySelectorAll("details[open]").forEach(picker => {
        if (picker !== active) picker.removeAttribute("open");
      });
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") pickerArea.current?.querySelectorAll("details[open]").forEach(picker => picker.removeAttribute("open"));
    };
    document.addEventListener("pointerdown", closeOtherPickers);
    document.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeOtherPickers); document.removeEventListener("keydown", closeOnEscape); };
  }, [open]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void workspaceRequest<Notice[]>("notifications").then(rows => {
        const failed = rows.find(row => row.kind === "failed");
        if (failed && localStorage.getItem("readcode.schedule.notice") !== failed.id) {
          localStorage.setItem("readcode.schedule.notice", failed.id);
          setFailureNotice(failed.text);
        }
      }).catch(() => {});
    }, 5000);
    return () => window.clearTimeout(timer);
  }, []);
  async function attachFile(file?: File) {
    if (!file) return;
    if (file.size > 4_000_000) { setError("Files must be under 4 MB."); return; }
    if (["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      setImage(file); setImagePreview(URL.createObjectURL(file)); setRemoveStoredImage(false); setError(""); return;
    }
    if (!/\.(txt|md|json|js|jsx|ts|tsx|css|html|py|yaml|yml|csv|xml|svg|log)$/i.test(file.name)) { setError("Scheduled attachments currently support UTF-8 text and code files."); return; }
    try {
      const content = await file.text();
      const next = `${text}${text ? "\n\n" : ""}Attached file: ${file.name}\n${content}`;
      if (next.length > 12000) { setError("The prompt and file must fit within 12,000 characters."); return; }
      setText(next); setAttachedName(file.name); setError("");
    } catch { setError("Could not read this file."); }
  }
  function toggleMicrophone() {
    if (recognition.current) { recognition.current.stop(); return; }
    const browser = window as Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) { setError("Voice input is unavailable in this browser."); return; }
    const capture = new Recognition();
    capture.lang = navigator.language || "en-US"; capture.continuous = false; capture.interimResults = false;
    capture.onresult = event => setText(current => `${current}${current ? " " : ""}${Array.from(event.results).map(result => result[0]?.transcript ?? "").join(" ")}`.slice(0, 12000));
    capture.onerror = () => setError("Voice input stopped. Try again or type your prompt.");
    capture.onend = () => { recognition.current = null; setListening(false); };
    recognition.current = capture; setListening(true); capture.start();
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!text.trim() || !projectId || !agentId || !date || !time) { setError("Complete every required field."); return; }
    submitting.current = true;
    setBusy(true); setError(""); setSuccess("");
    try {
      let attachments: { name: string; mime_type: string; data: string }[] | undefined;
      if (image) {
        const bytes = new Uint8Array(await image.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        attachments = [{ name: image.name, mime_type: image.type, data: btoa(binary) }];
      } else if (removeStoredImage) attachments = [];
      await workspaceRequest(editingId ? `schedules/${editingId}/edit` : "schedules", { project_id: projectId, agent_id: agentId, prompt: text,
        run_at: `${date}T${time}:00`, timezone: zone, recurrence: repeat, ...(attachments && { attachments }) });
      setSuccess(editingId ? "Scheduled task updated." : "Scheduled task created.");
      setEditingId("");
      await refresh();
    } catch (problem) { setError((problem as Error).message); }
    finally { submitting.current = false; setBusy(false); }
  }
  async function act(id: string, action: "cancel" | "pause" | "resume" | "run") {
    setError("");
    try { await workspaceRequest(`schedules/${id}/${action}`, {}); await refresh(); }
    catch (problem) { setError((problem as Error).message); }
  }
  async function showRuns(id: string) {
    try { const result = await workspaceRequest<Run[]>(`schedules/${id}/runs`); setRuns(current => ({ ...current, [id]: result })); }
    catch (problem) { setError((problem as Error).message); }
  }
  return <div className="workspace-schedule">
    {failureNotice && <div className="workspace-schedule-failure" role="alert"><span>{failureNotice}</span><button type="button" aria-label="Dismiss scheduled task error" onClick={() => setFailureNotice("")}>×</button></div>}
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Portal container={portal}>
        <Dialog.Backdrop className="workspace-source-backdrop workspace-project-source-backdrop" />
        <Dialog.Popup className="workspace-source-popup workspace-project-source-popup workspace-schedule-popup">
          <div className="workspace-source-top">
            <Dialog.Title>Schedule agent task</Dialog.Title>
            <Dialog.Close className="workspace-icon" aria-label="Close scheduled tasks" disabled={busy}><XIcon size={17} /></Dialog.Close>
          </div>
          <div className="workspace-schedule-body" ref={pickerArea}>
      <form className="workspace-stack workspace-source-form workspace-schedule-form" onSubmit={create}>
        <div className="workspace-schedule-composer workspace-composer" aria-label="Scheduled task prompt"><div className="workspace-composer-box">
          <textarea required aria-label="Prompt" maxLength={12000} rows={2} placeholder="Ask anything about your project" value={text} disabled={busy} onChange={event => setText(event.target.value)} />
          {imagePreview && <div className="workspace-schedule-image"><span role="img" aria-label={image?.name ?? "Attached image"} style={{ backgroundImage: `url("${imagePreview}")` }} /><button type="button" aria-label="Remove image" onClick={() => { URL.revokeObjectURL(imagePreview); setImagePreview(""); setImage(null); setRemoveStoredImage(true); }}><XIcon size={13} /></button></div>}
          {!imagePreview && editingId && !removeStoredImage && items.find(item => item.id === editingId)?.attachment_names.map(name => <small className="workspace-schedule-attachment" key={name}>{name}<button type="button" aria-label="Remove saved image" onClick={() => setRemoveStoredImage(true)}>×</button></small>)}
          {attachedName && <small className="workspace-schedule-attachment">Attached: {attachedName}</small>}
          <div className="workspace-composer-tools">
            <input ref={fileInput} className="workspace-attachment-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,.txt,.md,.json,.js,.jsx,.ts,.tsx,.css,.html,.py,.yaml,.yml,.csv,.xml,.svg,.log" onChange={event => { void attachFile(event.target.files?.[0]); event.target.value = ""; }} />
            <button className="workspace-icon workspace-attach" type="button" aria-label="Attach an image or text file" disabled={busy} onClick={() => fileInput.current?.click()}><PaperclipIcon size={18} weight="bold" /></button>
            <span className="workspace-schedule-composer-spacer" />
            <ModelPicker agents={agents} error="" selectedId={agentId} locked={busy} schedule onUnavailable={setError} onSelect={id => { setError(""); setAgentId(id); }} onManageAgents={() => { changeOpen(false); onManageAgents(); }} onConnected={onRefreshAgents} />
            {listening && <span className="workspace-listening" role="status">Listening…</span>}
            <button className="workspace-microphone" type="button" aria-label={listening ? "Stop voice input" : "Start voice input"} aria-pressed={listening} disabled={busy} onClick={toggleMicrophone}>{listening ? <StopIcon size={15} weight="fill" /> : <MicrophoneIcon size={17} weight="bold" />}</button>
            <button className="workspace-send" type="submit" aria-label={editingId ? "Save scheduled task" : "Schedule task"} disabled={busy || !text.trim()}><ArrowUpIcon size={17} weight="bold" /></button>
          </div>
        </div></div>
        <div className="workspace-schedule-grid"><ScheduleDatePicker value={date} disabled={busy} onChange={setDate} />
          <div className="workspace-schedule-time"><span>Execution time</span><details><summary aria-label="Choose execution time">{time || "Choose time"}</summary><div className="workspace-schedule-time-columns">{[24, 60].map((count, column) => <div key={count} role="group" aria-label={column ? "Minutes" : "Hours"}>{Array.from({ length: count }, (_, value) => { const part = String(value).padStart(2, "0"); const selected = time.split(":"); return <button key={part} type="button" aria-pressed={selected[column] === part} disabled={busy} onClick={event => { const next = column ? `${selected[0] || "00"}:${part}` : `${part}:${selected[1] || "00"}`; setTime(next); event.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" }); }}>{part}</button>; })}</div>)}</div></details></div></div>
        <div className="workspace-schedule-grid"><SchedulePicker label="Timezone" value={zone} disabled={busy} onChange={setZone} placeholder="Choose timezone" options={[...new Set([zone, "UTC", "Asia/Kolkata", "America/New_York", "America/Los_Angeles", "Europe/London"])].map(value => ({ value, label: value }))} /><SchedulePicker label="Repeat" value={repeat} disabled={busy} onChange={setRepeat} placeholder="Choose repeat" options={[{ value: "once", label: "One time" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }]} /></div>
        <SchedulePicker label="Repository" value={projectId} disabled={busy} onChange={setProjectId} placeholder="Choose repository" options={projects.map(project => ({ value: project.id, label: project.name }))} />
      </form>
      {error && <p role="alert" className="workspace-alert">{error}</p>}
      {success && <p role="status" className="workspace-repo-notice">{success}</p>}
      {showHistory && <>
      {items.map(item => <article key={item.id} className="workspace-schedule-item">
        <strong>{item.prompt}</strong><small>{projects.find(project => project.id === item.project_id)?.name ?? "Repository"} · {item.status} · {item.recurrence}</small>
        <small>Next: {item.run_at ? new Date(item.run_at).toLocaleString() : "None"} · Created: {new Date(item.created_at).toLocaleDateString()}</small>
        {item.last_result && <p>{item.last_result.slice(0, 240)}</p>}
        <div><button className="workspace-quiet" type="button" onClick={() => void showRuns(item.id)}>Results</button>
          {["SCHEDULED", "PAUSED"].includes(item.status) && <button className="workspace-quiet" type="button" onClick={() => {
            setEditingId(item.id); setText(item.prompt); setProjectId(item.project_id); setZone(item.timezone); setRepeat(item.recurrence); setImage(null); setImagePreview(""); setRemoveStoredImage(false); setAttachedName("");
            if (item.run_at) {
              const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: item.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(item.run_at)).map(part => [part.type, part.value]));
              setDate(`${parts.year}-${parts.month}-${parts.day}`); setTime(`${parts.hour}:${parts.minute}`);
            }
          }}>Edit</button>}
          {item.status === "SCHEDULED" && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "pause")}>Pause</button>}
          {item.status === "PAUSED" && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "resume")}>Resume</button>}
          {["SCHEDULED", "PAUSED", "FAILED"].includes(item.status) && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "run")}>Run now</button>}
          {!["COMPLETED", "CANCELLED"].includes(item.status) && <button className="workspace-quiet" type="button" onClick={() => void act(item.id, "cancel")}>Cancel</button>}</div>
        {runs[item.id]?.map(run => <div key={run.id}><small>{run.state} · attempt {run.attempts}</small><p>{run.result}</p>
          {run.thread_id && <button className="workspace-quiet" type="button" onClick={() => { onOpenThread(item.project_id, run.thread_id!); changeOpen(false); }}>Open conversation</button>}</div>)}
      </article>)}
      {notices.length > 0 && <><h3>Notifications</h3>{notices.slice(0, 10).map(notice => <p key={notice.id}>{notice.text} · {new Date(notice.created_at).toLocaleString()}</p>)}</>}</>}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
