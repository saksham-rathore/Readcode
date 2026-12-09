"use client";

import { useEffect, useState, type FormEvent } from "react";
import { workspaceRequest, type Agent, type Project } from "./api";

type Schedule = {
  id: string; project_id: string; prompt: string; run_at: string | null;
  timezone: string; recurrence: string; status: string; last_run_id: string | null; last_result: string | null;
  created_at: string;
};
type Run = { id: string; state: string; thread_id: string | null; result: string | null; attempts: number };
type Notice = { id: string; kind: string; text: string; created_at: string };

export default function ScheduledTasks({ projects, agents, selectedProject, selectedAgent, prompt, openRequest, onOpenThread }: {
  projects: Project[]; agents: Agent[]; selectedProject: string; selectedAgent: string;
  prompt: string; openRequest: number; onOpenThread: (projectId: string, threadId: string) => void;
}) {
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
  const [seenRequest, setSeenRequest] = useState(openRequest);
  if (openRequest !== seenRequest) { setSeenRequest(openRequest); if (openRequest) setOpen(true); }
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
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await workspaceRequest(editingId ? `schedules/${editingId}/edit` : "schedules", { project_id: projectId, agent_id: agentId, prompt: text,
        run_at: `${date}T${time}:00`, timezone: zone, recurrence: repeat });
      setEditingId("");
      await refresh();
    } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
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
    <button type="button" className="workspace-quiet" onClick={() => {
      setText(prompt); setProjectId(selectedProject); setAgentId(selectedAgent); setOpen(value => !value);
    }}>Schedule agent task</button>
    {open && <section className="workspace-schedule-panel" aria-label="Scheduled tasks">
      <div className="workspace-schedule-heading"><strong>Schedule agent task</strong><button type="button" aria-label="Close scheduled tasks" onClick={() => setOpen(false)}>×</button></div>
      <form onSubmit={create}>
        <label>Prompt<textarea required maxLength={12000} value={text} onChange={event => setText(event.target.value)} /></label>
        <div className="workspace-schedule-grid"><label>Execution date<input required type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
          <label>Execution time<input required type="time" value={time} onChange={event => setTime(event.target.value)} /></label></div>
        <div className="workspace-schedule-grid"><label>Timezone<select value={zone} onChange={event => setZone(event.target.value)}>
          {[...new Set([zone, "UTC", "Asia/Kolkata", "America/New_York", "America/Los_Angeles", "Europe/London"])].map(value => <option key={value}>{value}</option>)}
        </select></label><label>Repeat<select value={repeat} onChange={event => setRepeat(event.target.value)}>
          <option value="once">One time</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
        </select></label></div>
        <label>Repository<select required value={projectId} onChange={event => setProjectId(event.target.value)}>
          <option value="">Choose repository</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select></label>
        <label>Model<select required value={agentId} onChange={event => setAgentId(event.target.value)}>
          <option value="">Choose model</option>{agents.filter(agent => agent.available).map(agent => <option key={agent.id} value={agent.id}>{agent.label}</option>)}
        </select></label>
        <button type="submit" disabled={busy}>{busy ? "Saving…" : editingId ? "Save changes" : "Schedule task"}</button>
      </form>
      {error && <p role="alert" className="workspace-alert">{error}</p>}
      <h3>Scheduled tasks</h3>
      {items.map(item => <article key={item.id} className="workspace-schedule-item">
        <strong>{item.prompt}</strong><small>{projects.find(project => project.id === item.project_id)?.name ?? "Repository"} · {item.status} · {item.recurrence}</small>
        <small>Next: {item.run_at ? new Date(item.run_at).toLocaleString() : "None"} · Created: {new Date(item.created_at).toLocaleDateString()}</small>
        {item.last_result && <p>{item.last_result.slice(0, 240)}</p>}
        <div><button type="button" onClick={() => void showRuns(item.id)}>Results</button>
          {["SCHEDULED", "PAUSED"].includes(item.status) && <button type="button" onClick={() => {
            setEditingId(item.id); setText(item.prompt); setProjectId(item.project_id); setZone(item.timezone); setRepeat(item.recurrence);
            if (item.run_at) {
              const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: item.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(item.run_at)).map(part => [part.type, part.value]));
              setDate(`${parts.year}-${parts.month}-${parts.day}`); setTime(`${parts.hour}:${parts.minute}`);
            }
          }}>Edit</button>}
          {item.status === "SCHEDULED" && <button type="button" onClick={() => void act(item.id, "pause")}>Pause</button>}
          {item.status === "PAUSED" && <button type="button" onClick={() => void act(item.id, "resume")}>Resume</button>}
          {["SCHEDULED", "PAUSED", "FAILED"].includes(item.status) && <button type="button" onClick={() => void act(item.id, "run")}>Run now</button>}
          {!["COMPLETED", "CANCELLED"].includes(item.status) && <button type="button" onClick={() => void act(item.id, "cancel")}>Cancel</button>}</div>
        {runs[item.id]?.map(run => <div key={run.id}><small>{run.state} · attempt {run.attempts}</small><p>{run.result}</p>
          {run.thread_id && <button type="button" onClick={() => onOpenThread(item.project_id, run.thread_id!)}>Open conversation</button>}</div>)}
      </article>)}
      {notices.length > 0 && <><h3>Notifications</h3>{notices.slice(0, 10).map(notice => <p key={notice.id}>{notice.text} · {new Date(notice.created_at).toLocaleString()}</p>)}</>}
    </section>}
  </div>;
}
