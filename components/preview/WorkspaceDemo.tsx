"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, ArrowUpRight, Check, GitBranch, Pause, Play } from "@phosphor-icons/react";
import { AgentAvatar, type AgentShape } from "@/components/ui/AgentAvatar";

const steps = [
  { name: "Project", shape: "orange", tool: "Repository", title: "Build a filter for the activity feed", action: "Add the project", body: "Our feed mixes finished requests with actions waiting for approval. Start by importing the app folder, or clone a public repository.", artifact: "activity-app", lines: ["app/feed.tsx", "lib/activity.ts"], next: "Start a task thread" },
  { name: "Thread", shape: "flower", tool: "Model selection", title: "Give the filter its own thread", action: "Ask your model", body: "Open a worktree for this task and choose a configured model. The thread saves the conversation while you work on its branch.", artifact: "Pending approvals filter", lines: ["You · How should the pending filter work?", "Model · Show only activities that still need a decision."], next: "Open the file" },
  { name: "Files", shape: "ghost", tool: "File editor", title: "Wire up the Pending view", action: "Edit the feed", body: "Open the feed component in Files. Use the model’s suggestion to edit the list, then save the file in this thread’s worktree.", artifact: "app/feed.tsx", lines: ["const pending = activities.filter(", '  item => item.status === "pending"', ");"], next: "Inspect the diff" },
  { name: "Changes", shape: "mech", tool: "Git diff", title: "Check what the filter changes", action: "Review and checkpoint", body: "Compare the old list with the new one. When the diff looks right, save a checkpoint so you can return to this version.", artifact: "app/feed.tsx", lines: ["− <Feed items={activities} />", "+ <Feed items={pending} />"], next: "See the desktop notch" },
  { name: "Notch", shape: "hexagon", tool: "Desktop activity", title: "Check Git status from the notch", action: "Review an action", body: "On the desktop app, open the notch for this thread. Review a suggested Git status check there, or return to the full workspace.", artifact: "Suggested action", lines: ["Inspect Git status and recent commits"], next: "Replay walkthrough" },
] satisfies { name: string; shape: AgentShape; tool: string; title: string; action: string; body: string; artifact: string; lines: string[]; next: string }[];

function NotchPreview({ approved }: { approved: boolean }) {
  return <svg className="rc-notch-art" viewBox="0 0 280 86" role="img" aria-label={approved ? "Desktop notch showing a finished Git status check" : "Desktop notch showing an action awaiting approval"}>
    <rect x="1" y="1" width="278" height="84" rx="12" fill="#edf3ff" />
    <path d="M16 10h248" stroke="#b3c7ed" />
    <rect x="62" y="7" width="156" height="59" rx="15" fill="#20242d" />
    <path d="M77 27h4v-4h8v4h4v12H77z" fill="#70deaa" />
    <path d="M80 29h3v3h-3zm7 0h3v3h-3z" fill="white" />
    <circle className="rc-notch-light" cx="201" cy="20" r="3" fill="#70deaa" />
    <text x="101" y="33" fill="white" fontSize="10">Pending filter</text>
    <text x="77" y="52" fill="#d3dcea" fontSize="9">{approved ? "Git status · finished" : "Git status · approval needed"}</text>
  </svg>;
}

const motionQuery = "(prefers-reduced-motion: no-preference)";
function subscribeToMotion(change: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

export default function WorkspaceDemo() {
  const scene = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const autoPlay = useSyncExternalStore(subscribeToMotion, () => window.matchMedia(motionQuery).matches, () => false);
  const [playOverride, setPlaying] = useState<boolean | null>(null);
  const playing = playOverride ?? autoPlay;
  const [approved, setApproved] = useState(false);
  const [pendingOnly, setPendingOnly] = useState(false);
  useEffect(() => {
    if (!playing || !scene.current) return;
    let timer: number;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearInterval(timer);
      if (entry.isIntersecting) timer = window.setInterval(() => {
        setIndex(i => (i + 1) % steps.length);
        setApproved(false);
      }, 8500);
    }, { threshold: .2 });
    observer.observe(scene.current);
    return () => { observer.disconnect(); window.clearInterval(timer); };
  }, [playing]);
  function select(i: number) {
    setPlaying(false);
    setIndex(i);
    setApproved(false);
  }
  const step = steps[index];
  return (
    <div id="demo" ref={scene} className={playing ? "rc-scene" : "rc-scene rc-paused"}>
      <div className="rc-window">
        <header className="rc-top">
          <span className="rc-lights" aria-hidden="true"><i /><i /><i /></span>
          <span>readcode</span>
          <button onClick={() => setPlaying(!playing)}>{playing ? <Pause size={12} /> : <Play size={12} />}{playing ? "Pause" : "Play"} walkthrough</button>
        </header>
        <div className="rc-body">
          <aside className="rc-sidebar" aria-label="Walkthrough steps">
            {steps.map((item, i) => <button key={item.name} aria-label={item.name} aria-current={index === i ? "step" : undefined} className={`rc-agent tone-${i} ${index === i ? "selected" : ""}`} onClick={() => select(i)}>
              <AgentAvatar type={item.shape} size={40} seed={i / steps.length} />
              <span><b>{item.name}</b><small>{item.action}</small></span>{index === i && <i />}
            </button>)}
            <div className="rc-project"><GitBranch size={14} /> activity-app</div>
            <div className="rc-sidebar-foot">Example workspace</div>
          </aside>
          <section className="rc-chat" aria-label="Example task">
            <div className="rc-chat-head"><AgentAvatar type={step.shape} size={24} /><b>{step.name}</b><i /></div>
            <div className="rc-conversation" key={index}>
              <div className="rc-timestamp">ACTIVITY APP · STEP {index + 1} OF {steps.length}</div>
              <div className="rc-bubble rc-outgoing">Add a Pending view so I can find requests that need my approval.</div>
              <div className="rc-bubble rc-response"><strong>{step.title}</strong><p>{step.body}</p></div>
              <div className="rc-result">
                <div className="rc-result-title"><span><Check size={14} /></span><strong>{step.artifact}</strong></div>
                {index === 4 && <NotchPreview approved={approved} />}
                <div className="rc-example-lines">{step.lines.map(line => <code key={line}>{line}</code>)}</div>
                {index === 4 && <button disabled={approved} onClick={() => { setPlaying(false); setApproved(true); }}>{approved ? "Finished · worktree clean after checkpoint" : "Approve example check"}</button>}
              </div>
              {(index === 0 || index === 3) && (
                <div className="rc-result">
                  <div className="rc-result-title"><strong>Activity feed preview</strong></div>
                  <div className="rc-filter-options" role="group" aria-label="Filter example activity">
                    {["All", "Pending"].map((label, i) => (
                      <button key={label} aria-pressed={pendingOnly === Boolean(i)} onClick={() => {
                        setPlaying(false);
                        setPendingOnly(Boolean(i));
                      }}>{label}</button>
                    ))}
                  </div>
                  <div className="rc-example-lines">
                    <code>Git status check · awaiting approval</code>
                    {!pendingOnly && <code>Model reply · finished</code>}
                  </div>
                </div>
              )}
            </div>
            <button className="rc-composer rc-next-step" onClick={() => select((index + 1) % steps.length)}>{step.next}<ArrowRight size={16} /></button>
          </section>
          <aside className="rc-details">
            <div className="rc-identity"><AgentAvatar type={step.shape} size={78} /><h3>{step.tool}</h3><p>{step.action}</p></div>
            <h4>Project details</h4>
            <div className="rc-detail-card"><div><b>Repository</b><span>activity-app</span></div><div><b>Task</b><span>Pending filter</span></div></div>
            <div className="rc-detail-card"><div><b>Workflow</b><span>{index + 1} / 5</span></div><div className="rc-meter"><i style={{width: `${(index + 1) * 20}%`}} /></div><small>{step.title}</small></div>
            <a className="rc-workspace-link" href="/workspace">Open your workspace <ArrowUpRight size={14} /></a>
          </aside>
        </div>
      </div>
    </div>
  );
}
