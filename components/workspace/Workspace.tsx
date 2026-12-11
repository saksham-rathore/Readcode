"use client";

import { useTransientText } from "./useTransientText";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowBendUpLeftIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, CaretDownIcon, CheckIcon, CheckCircleIcon, ClockIcon, CopyIcon, CpuIcon, FilesIcon, FolderSimpleIcon, GitBranchIcon, GitForkIcon, LinkIcon, MagnifyingGlassIcon, MicrophoneIcon, NotePencilIcon, PaperclipIcon, PencilSimpleIcon, PictureInPictureIcon, SidebarSimpleIcon, StopIcon, XIcon } from "@phosphor-icons/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AgentAvatar, type AgentShape } from "@/components/ui/AgentAvatar";
import { ResponseProgress } from "./ResponseProgress";
import { StreamingMessageContent } from "./StreamingMessageContent";
import { useReadcodeDesktop } from "@/lib/readcode-desktop";
import { streamWorkspaceChat, workspaceRequest, type Agent, type AgentEvent, type AgentEventBatch, type AgentExecution, type History, type Message, type Project, type TaskStatus, type Thread, type WorkspaceActivity } from "./api";
import ScheduledTasks from "./ScheduledTasks";
import RepositoryPanel, { type RepositoryTab } from "./RepositoryPanel";
import ModelPicker from "./ModelPicker";
import SidebarUsage from "./SidebarUsage";
import ProjectSourcePicker from "./ProjectSourcePicker";
import ProfileDialog from "./ProfileDialog";
import ShortcutGuide, { type ProfileAccount, type ShortcutKey } from "./ShortcutGuide";
import WorkspaceActions from "./WorkspaceActions";
import WorkspacePreview from "./WorkspacePreview";
import WorkspacePullRequests from "./WorkspacePullRequests";
import WorkspaceSideChat from "./WorkspaceSideChat";
import WorkspaceTerminal from "./WorkspaceTerminal";
import "./workspace.css";
import "./workspace-appearance.css";

const themeKey = "readcode.workspace.theme";
const darkPreference = "(prefers-color-scheme: dark)";
const notchDesktopNotice = "Open Readcode in the desktop app to use Universal Notch.";
type Theme = "light" | "dark";
type ThreadWorktree = { imported: boolean; ready: boolean; branch: string | null };
type SpeechCapture = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function currentTheme(): Theme {
  try {
    const value = localStorage.getItem(themeKey);
    if (value === "light" || value === "dark") return value;
  } catch { /* Fall back to the system theme. */ }
  return window.matchMedia(darkPreference).matches ? "dark" : "light";
}

function subscribeToSystemTheme(listener: () => void) {
  const media = window.matchMedia(darkPreference);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function MessageContent({ content }: { content: string }) {
  return <div className="workspace-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown></div>;
}

function messageTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = date.toDateString() === new Date().toDateString() ? "Today" : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  return `${day} ${new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date)}`;
}

async function encodeAttachment(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return { name: file.name, mime_type: file.type || "application/octet-stream", data: btoa(binary) };
}

function ProjectSwitcher({ projects, projectId, disabled, onChange }: { projects: Project[]; projectId: string; disabled: boolean; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = projects.find(item => item.id === projectId);

  useEffect(() => {
    if (!open) return;
    options.current[Math.max(0, projects.findIndex(item => item.id === projectId))]?.focus();
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, projectId, projects]);

  function closeAndFocus() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className="workspace-project-picker" ref={picker} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} type="button" className="workspace-nav-project-select" aria-label="Choose project" aria-haspopup="menu" aria-expanded={open} aria-controls="workspace-project-menu" disabled={disabled || !projects.length} onClick={() => setOpen(value => !value)} onKeyDown={event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); }
      if (event.key === "Escape" && open) { event.preventDefault(); setOpen(false); }
    }}>
      <FolderSimpleIcon size={16} weight="bold" aria-hidden="true" />
      <span className="workspace-project-name">{selected?.name ?? "Workspace"}</span>
      <CaretDownIcon className="workspace-project-chevron" size={14} weight="bold" aria-hidden="true" />
    </button>
    <div id="workspace-project-menu" className="workspace-project-menu" role="menu" aria-label="Projects" aria-hidden={!open}>
      {projects.map((item, index) => <button key={item.id} ref={element => { options.current[index] = element; }} type="button" role="menuitemradio" aria-checked={item.id === projectId} tabIndex={-1} onClick={() => { onChange(item.id); closeAndFocus(); }} onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); closeAndFocus(); }
        if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? projects.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + projects.length) % projects.length;
          options.current[next]?.focus();
        }
      }}>
        <span>{item.name}</span>
        {item.id === projectId && <CheckIcon size={15} weight="bold" aria-hidden="true" />}
      </button>)}
    </div>
  </div>;
}

export default function Workspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [account, setAccount] = useState<ProfileAccount | null>(null);
  const [modelError, setModelError] = useTransientText();
  const [projectId, setProjectId] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [threadId, setThreadId] = useState("");
  const [histories, setHistories] = useState<Record<string, History>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [attachments, setAttachments] = useState<Record<string, { file: File; preview: string | null }[]>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [sendingPrompt, setSendingPrompt] = useState<Record<string, string>>({});
  const [sendingAt, setSendingAt] = useState<Record<string, string>>({});
  const [streamingReplies, setStreamingReplies] = useState<Record<string, string>>({});
  const [githubPushToken, setGithubPushToken] = useState("");
  const [workingNow, setWorkingNow] = useState(0);
  const [workDurations, setWorkDurations] = useState<Record<string, number>>({});
  const [copiedMessageId, setCopiedMessageId] = useState("");
  const [copiedLinkId, setCopiedLinkId] = useState("");
  const [editingMessageId, setEditingMessageId] = useState("");
  const [editedMessage, setEditedMessage] = useState("");
  const [editError, setEditError] = useTransientText();
  const [savingMessage, setSavingMessage] = useState(false);
  const [branchingMessageId, setBranchingMessageId] = useState("");
  const [remoteRuns, setRemoteRuns] = useState<string[]>([]);
  const [executions, setExecutions] = useState<Record<string, AgentExecution | null>>({});
  const [agentEvents, setAgentEvents] = useState<Record<string, AgentEvent[]>>({});
  const [chatErrors, setChatErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useTransientText();
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useTransientText();
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [creatingThread, setCreatingThread] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [draftAgent, setDraftAgent] = useState("default");
  const [setupPrompt, setSetupPrompt] = useState<"project" | "agent" | null>(null);
  const [modelPickerRequest, setModelPickerRequest] = useState(0);
  const [providerFilter, setProviderFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [showNav, setShowNav] = useState(false);
  const [repoPreference, setRepoPreference] = useState<boolean>();
  const [repoTab, setRepoTab] = useState<RepositoryTab>("files");
  const [repoRefresh, setRepoRefresh] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(true);
  const [showProfile, setShowProfile] = useState(false);
  const [scheduleRequest, setScheduleRequest] = useState(0);
  const [activeSurface, setActiveSurface] = useState<ShortcutKey | null>(null);
  const [featureWidth, setFeatureWidth] = useState(320);
  const [navigation, setNavigation] = useState<Array<{ projectId: string; threadId: string }>>([]);
  const [navigationIndex, setNavigationIndex] = useState(-1);
  const [detailsThreadId, setDetailsThreadId] = useState("");
  const [detailsPosition, setDetailsPosition] = useState({ top: 0, left: 0 });
  const [threadWorktrees, setThreadWorktrees] = useState<Record<string, ThreadWorktree | "unavailable">>({});
  const navigating = useRef(false);
  const detailsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const browserTheme = useSyncExternalStore(subscribeToSystemTheme, currentTheme, () => undefined);
  const desktop = useReadcodeDesktop();
  const messages = useRef<HTMLDivElement>(null);
  const editAnchor = useRef<HTMLButtonElement>(null);
  const editPanel = useRef<HTMLElement>(null);
  const followMessages = useRef(true);
  const autoScrolling = useRef(false);
  const autoScrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewedThread = useRef("");
  const attachmentInput = useRef<HTMLInputElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const threadSearch = useRef<HTMLInputElement>(null);
  const shell = useRef<HTMLElement>(null);
  const createdThreadId = useRef("");
  const chatControllers = useRef<Record<string, AbortController>>({});
  const speech = useRef<SpeechCapture | null>(null);

  const project = projects.find(item => item.id === projectId);
  const thread = threads.find(item => item.id === threadId);
  const showRepo = !showShortcuts && (repoPreference ?? false);
  const history = histories[threadId];
  const editingMessage = history?.messages.find(item => item.id === editingMessageId && item.role === "user");
  const threadPending = pending[threadId];
  const streamingReply = streamingReplies[threadId] ?? "";
  const execution = executions[threadId];
  const previousExecutionState = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!threadId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await workspaceRequest<AgentExecution | null>(`threads/${threadId}/execution`, undefined, controller.signal);
        if (!controller.signal.aborted) {
          const previous = previousExecutionState.current[threadId];
          previousExecutionState.current[threadId] = result?.state ?? "COMPLETED";
          setExecutions(items => ({ ...items, [threadId]: result }));
          const activity = await workspaceRequest<AgentEventBatch>(`threads/${threadId}/agent-events`, undefined, controller.signal);
          if (!controller.signal.aborted) setAgentEvents(items => {
            const live = items[threadId] ?? [];
            const known = new Set(activity.events.map(event => event.id));
            return { ...items, [threadId]: [...activity.events, ...live.filter(event => !event.id || !known.has(event.id))].slice(-200) };
          });
          if (previous === "RUNNING" && !result) {
            void workspaceRequest<History>(`threads/${threadId}`).then(history => {
              if (!controller.signal.aborted) setHistories(items => ({ ...items, [threadId]: history }));
            }).catch(() => {});
            setRepoRefresh(value => value + 1);
          }
        }
      } catch { /* Keep the last known state during a transient network error. */ }
      finally { if (!controller.signal.aborted) timer = setTimeout(load, 5000); }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [threadId]);
  async function controlExecution(action: "cancel" | "snooze" | "resume") {
    if (!execution) return;
    try {
      const result = await workspaceRequest<AgentExecution>(`threads/${threadId}/execution/${execution.id}/${action}`, {});
      setExecutions(items => ({ ...items, [threadId]: result }));
    } catch (problem) { setChatErrors(items => ({ ...items, [threadId]: (problem as Error).message })); }
  }
  function recordAgentEvent(id: string, event: AgentEvent) {
    setAgentEvents(items => ({ ...items, [id]: event.id && items[id]?.some(existing => existing.id === event.id)
      ? items[id] : [...(items[id] ?? []), event].slice(-200) }));
  }
  function stopAgent(id: string) {
    const execution = executions[id];
    if (execution?.state === "RUNNING") {
      void workspaceRequest<AgentExecution>(`threads/${id}/execution/${execution.id}/cancel`, {})
        .then(result => setExecutions(items => ({ ...items, [id]: result })))
        .catch(error => setChatErrors(items => ({ ...items, [id]: (error as Error).message })));
    }
    chatControllers.current[id]?.abort();
  }
  useEffect(() => {
    if (!history) return;
    const loaded: Record<string, number> = {};
    for (const message of history.messages) {
      if (message.role !== "assistant") continue;
      try {
        const stored = Number(localStorage.getItem(`readcode.workDuration.${message.id}`));
        if (Number.isFinite(stored) && stored > 0) loaded[message.id] = stored;
      } catch { /* Storage is optional. */ }
    }
    if (Object.keys(loaded).length) setWorkDurations(current => ({ ...current, ...loaded }));
  }, [history]);
  const draftId = threadId || `new:${projectId}`;
  const prompt = drafts[draftId] ?? "";
  const pushRequested = /^https:\/\/(github\.com|gitlab\.com)\//.test(project?.repository_url ?? "") && /\b(push|publish)\b/i.test(prompt);
  const agentId = thread?.agent_id ?? draftAgent;
  const selectedAgent = agents?.find(item => item.id === agentId);
  const detailsThread = threads.find(item => item.id === detailsThreadId);
  const detailsProject = projects.find(item => item.id === detailsThread?.project_id);
  const detailsAgent = agents?.find(item => item.id === detailsThread?.agent_id);
  const detailsWorktree = detailsThread ? threadWorktrees[detailsThread.id] : undefined;
  useEffect(() => {
    if (!detailsThreadId) return;
    const controller = new AbortController();
    workspaceRequest<ThreadWorktree>(`threads/${detailsThreadId}/worktree`, undefined, controller.signal)
      .then(status => { if (!controller.signal.aborted) setThreadWorktrees(items => ({ ...items, [detailsThreadId]: status })); })
      .catch(() => { if (!controller.signal.aborted) setThreadWorktrees(items => ({ ...items, [detailsThreadId]: "unavailable" })); });
    return () => controller.abort();
  }, [detailsThreadId]);
  useEffect(() => () => { if (detailsTimer.current) clearTimeout(detailsTimer.current); }, []);

  function closeThreadDetails() {
    if (detailsTimer.current) clearTimeout(detailsTimer.current);
    setDetailsThreadId("");
  }

  function openThreadDetails(id: string, button: HTMLButtonElement, delay = 150) {
    if (detailsTimer.current) clearTimeout(detailsTimer.current);
    detailsTimer.current = setTimeout(() => {
      if (!button.isConnected) return;
      const bounds = button.getBoundingClientRect();
      const nav = shell.current?.querySelector(".workspace-nav")?.getBoundingClientRect();
      setDetailsPosition({
        top: Math.max(12, Math.min(bounds.top, window.innerHeight - 210)),
        left: Math.max(12, Math.min((nav?.right ?? bounds.right) + 9, window.innerWidth - 258)),
      });
      setDetailsThreadId(id);
    }, delay);
  }
  useLayoutEffect(() => {
    const anchor = editAnchor.current;
    const panel = editPanel.current;
    const chat = panel?.parentElement;
    if (!editingMessage || !anchor || !panel || !chat) return;
    function positionPanel() {
      if (!anchor || !panel || !chat) return;
      const anchorBounds = anchor.getBoundingClientRect();
      const chatBounds = chat.getBoundingClientRect();
      const panelBounds = panel.getBoundingClientRect();
      const composerTop = composerInput.current?.getBoundingClientRect().top ?? chatBounds.bottom;
      const availableBottom = Math.min(chatBounds.bottom, composerTop) - chatBounds.top - 12;
      const below = anchorBounds.bottom - chatBounds.top + 8;
      const above = anchorBounds.top - chatBounds.top - panelBounds.height - 8;
      const top = below + panelBounds.height <= availableBottom ? below : above;
      panel.style.top = `${Math.max(12, Math.min(top, chatBounds.height - panelBounds.height - 12))}px`;
      panel.style.right = `${Math.max(12, Math.min(chatBounds.right - anchorBounds.right, chatBounds.width - panelBounds.width - 12))}px`;
    }
    positionPanel();
    const observer = new ResizeObserver(positionPanel);
    observer.observe(panel);
    const scroller = messages.current;
    scroller?.addEventListener("scroll", positionPanel);
    window.addEventListener("resize", positionPanel);
    return () => {
      observer.disconnect();
      scroller?.removeEventListener("scroll", positionPanel);
      window.removeEventListener("resize", positionPanel);
    };
  }, [editingMessage, threadId]);
  useEffect(() => {
    if (!projectId) return;
    if (navigating.current) { navigating.current = false; return; }
    const current = navigation[navigationIndex];
    if (current?.projectId === projectId && current.threadId === threadId) return;
    setNavigation(items => [...items.slice(0, navigationIndex + 1), { projectId, threadId }]);
    setNavigationIndex(navigationIndex + 1);
  }, [projectId, threadId, navigation, navigationIndex]);
  function navigateHistory(offset: number) {
    const next = navigationIndex + offset;
    const destination = navigation[next];
    if (!destination) return;
    navigating.current = true;
    setNavigationIndex(next);
    setProjectId(destination.projectId);
    setThreadId(destination.threadId);
    setShowNav(false);
  }
  useEffect(() => { if (searchOpen) threadSearch.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    if (!threadPending) return;
    const tick = () => setWorkingNow(Date.now());
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [threadPending]);
  const userAvatar: AgentShape = account?.avatar === "cat" ? "orange" : (["clover", "ghost", "flower", "mech", "square", "hexagon", "star"] as const).includes(account?.avatar as "clover") ? account!.avatar as AgentShape : "clover";
  useEffect(() => () => { speech.current?.abort(); speech.current = null; }, [draftId]);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

  async function copyMessage(message: Message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMessageId(message.id);
      setCopiedLinkId("");
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => { setCopiedMessageId(""); setCopiedLinkId(""); }, 2000);
    } catch {
      setNotice("Could not copy this response. Check clipboard access and try again.");
    }
  }

  async function copyMessageLink(message: Message) {
    const url = new URL("/workspace", window.location.origin);
    url.searchParams.set("project", projectId);
    url.searchParams.set("thread", threadId);
    url.hash = `message-${message.id}`;
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedLinkId(message.id);
      setCopiedMessageId("");
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => { setCopiedMessageId(""); setCopiedLinkId(""); }, 2000);
    } catch {
      setNotice("Could not copy the message link. Check clipboard access and try again.");
    }
  }

  async function saveEditedMessage(message: Message) {
    const content = editedMessage.trim();
    if (!content || savingMessage || pending[threadId]) return;
    if (!modelAvailable) { setEditError("Select a configured model before rerunning this message."); return; }
    setSavingMessage(true);
    setEditError("");
    try {
      const messages = history?.messages ?? [];
      const messageIndex = messages.findIndex(item => item.id === message.id);
      if (messageIndex < 0) throw new Error("This message is no longer in the thread. Refresh and try again.");
      const previousResponse = messages.slice(0, messageIndex).reverse().find(item => item.role === "assistant");
      let branch: History;
      if (previousResponse) {
        branch = await workspaceRequest<History>(`threads/${threadId}/messages/${previousResponse.id}/branch`, {});
      } else {
        const created = await workspaceRequest<Thread>(`projects/${projectId}/threads`, {
          title: Array.from(content.replace(/\s+/g, " ")).slice(0, 80).join(""),
          agent_id: thread?.agent_id ?? agentId,
        });
        branch = { ...created, messages: [] };
      }
      setThreads(items => [branch, ...items.filter(item => item.id !== branch.id)]);
      setHistories(items => ({ ...items, [branch.id]: branch }));
      createdThreadId.current = branch.id;
      setThreadId(branch.id);
      setShowNav(false);
      setEditingMessageId("");
      void rerunEditedPrompt(branch.id, content, branch.messages.length);
    } catch (error) {
      setEditError((error as Error).message);
    } finally {
      setSavingMessage(false);
    }
  }

  async function rerunEditedPrompt(id: string, content: string, priorMessageCount: number) {
    const startedAt = Date.now();
    const controller = new AbortController();
    chatControllers.current[id] = controller;
    setPending(items => ({ ...items, [id]: true }));
    setSendingPrompt(items => ({ ...items, [id]: content }));
    setSendingAt(items => ({ ...items, [id]: new Date(startedAt).toISOString() }));
    setStreamingReplies(items => ({ ...items, [id]: "" }));
    setAgentEvents(items => ({ ...items, [id]: [] }));
    setChatErrors(items => ({ ...items, [id]: "" }));
    try {
      await streamWorkspaceChat({ conversation_id: id, prompt: content }, chunk => {
        setStreamingReplies(items => ({ ...items, [id]: (items[id] ?? "") + chunk }));
      }, controller.signal, result => setExecutions(items => ({ ...items, [id]: result })),
      event => recordAgentEvent(id, event), executionId => setExecutions(items => ({ ...items, [id]: { id: executionId, state: "RUNNING", reset_at: null, snoozed: false, reason: "running" } })));
      window.dispatchEvent(new Event("readcode:usage-updated"));
      setRepoRefresh(value => value + 1);
      const result = await workspaceRequest<History>(`threads/${id}`);
      if (result.messages.length <= priorMessageCount) setDrafts(items => ({ ...items, [id]: content }));
      const lastReply = result.messages.length > priorMessageCount
        ? [...result.messages].reverse().find(item => item.role === "assistant") : undefined;
      if (lastReply) {
        const duration = Date.now() - startedAt;
        setWorkDurations(items => ({ ...items, [lastReply.id]: duration }));
        try { localStorage.setItem(`readcode.workDuration.${lastReply.id}`, String(duration)); } catch { /* Storage is optional. */ }
      }
      setHistories(items => ({ ...items, [id]: result }));
    } catch (error) {
      setDrafts(items => ({ ...items, [id]: content }));
      if ((error as Error).name !== "AbortError") setChatErrors(items => ({ ...items, [id]: (error as Error).message }));
    } finally {
      delete chatControllers.current[id];
      setPending(items => ({ ...items, [id]: false }));
      setSendingPrompt(items => ({ ...items, [id]: "" }));
      setSendingAt(items => ({ ...items, [id]: "" }));
      setStreamingReplies(items => ({ ...items, [id]: "" }));
      setRemoteRuns(items => items.filter(item => item !== id));
    }
  }

  async function branchFromResponse(message: Message) {
    if (!threadId || branchingMessageId) return;
    setBranchingMessageId(message.id);
    try {
      const branch = await workspaceRequest<History>(`threads/${threadId}/messages/${message.id}/branch`, {});
      setThreads(items => [branch, ...items.filter(item => item.id !== branch.id)]);
      setHistories(items => ({ ...items, [branch.id]: branch }));
      setThreadId(branch.id);
      setShowNav(false);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBranchingMessageId("");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/account", { signal: controller.signal, cache: "no-store" })
      .then(response => response.json())
      .then(data => { if (!controller.signal.aborted && data.account) setAccount(data.account); })
      .catch(() => {});
    return () => controller.abort();
  }, [showShortcuts]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const connection = url.searchParams.get("connection");
    if (!connection) return;
    const timer = window.setTimeout(() => setNotice(connection === "copilot" ? "GitHub Copilot connected. Choose it from Models." : "GitHub Copilot could not connect. Try Connect again."), 0);
    url.searchParams.delete("connection");
    window.history.replaceState(null, "", url);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!Object.values(chatErrors).some(Boolean)) return;
    const timer = window.setTimeout(() => setChatErrors({}), 5000);
    return () => window.clearTimeout(timer);
  }, [chatErrors]);
  useEffect(() => {
    if (!setupPrompt) return;
    const timer = window.setTimeout(() => setSetupPrompt(null), 5000);
    return () => window.clearTimeout(timer);
  }, [setupPrompt]);

  function toggleMicrophone() {
    if (speech.current) {
      speech.current.stop();
      return;
    }
    const browser = window as Window & {
      SpeechRecognition?: new () => SpeechCapture;
      webkitSpeechRecognition?: new () => SpeechCapture;
    };
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) {
      setMicError("Voice input is unavailable in this browser. You can still type your message.");
      return;
    }
    const capture = new Recognition();
    capture.lang = navigator.language || "en-US";
    capture.continuous = false;
    capture.interimResults = false;
    capture.onresult = event => {
      const transcript = Array.from(event.results).map(result => result[0]?.transcript ?? "").join(" ").trim();
      if (transcript) setDrafts(items => {
        const current = items[draftId] ?? "";
        const next = `${current}${current && !/\s$/.test(current) ? " " : ""}${transcript}`;
        return next.length <= 12000 ? { ...items, [draftId]: next } : items;
      });
    };
    capture.onerror = event => {
      if (event.error !== "aborted") setMicError(event.error === "not-allowed" ? "Microphone access was blocked. Allow access in your browser and try again." : "Voice input stopped. Please try again or type your message.");
    };
    capture.onend = () => { if (speech.current === capture) speech.current = null; setListening(false); };
    setMicError("");
    try {
      speech.current = capture;
      capture.start();
      setListening(true);
    } catch {
      speech.current = null;
      setMicError("Could not start the microphone. Please try again.");
    }
  }
  const modelAvailable = agents?.some(agent => agent.id === agentId && agent.available);
  const visibleThreads = threads.filter(item =>
    item.project_id === projectId && item.title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const replying = (id: string) => pending[id] || remoteRuns.includes(id);

  useEffect(() => {
    const container = messages.current;
    if (!container) return;
    const changedThread = viewedThread.current !== threadId;
    viewedThread.current = threadId;
    if (changedThread) followMessages.current = true;
    if (!changedThread && !followMessages.current) return;
    autoScrolling.current = true;
    if (autoScrollTimer.current) clearTimeout(autoScrollTimer.current);
    const frame = window.requestAnimationFrame(() => container.scrollTo({ top: container.scrollHeight, behavior: streamingReply || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }));
    autoScrollTimer.current = setTimeout(() => { autoScrolling.current = false; }, 700);
    return () => { window.cancelAnimationFrame(frame); if (autoScrollTimer.current) clearTimeout(autoScrollTimer.current); };
  }, [history, threadId, threadPending, streamingReply]);

  useEffect(() => {
    const targetId = window.location.hash.slice(1);
    if (!history || !/^message-[a-f0-9-]{36}$/.test(targetId)) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (target && messages.current?.contains(target)) {
        target.scrollIntoView({ block: "center" });
        followMessages.current = false;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [history, threadId]);

  async function attachLocalFile(file: File | undefined) {
    if (!file) return;
    const supported = /\.(txt|md|json|js|jsx|ts|tsx|css|html|py|yaml|yml|csv|xml|svg|log|pdf|docx)$/i.test(file.name) || ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type);
    if (!supported) { setMicError("Choose an image, PDF, Word document, or UTF-8 text/code file."); return; }
    if (file.size > 4_000_000) { setMicError("Each attachment must be under 4 MB."); return; }
    if ((attachments[draftId] ?? []).length >= 4) { setMicError("Attach up to four files per message."); return; }
    const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    setAttachments(items => ({ ...items, [draftId]: [...(items[draftId] ?? []), { file, preview }] }));
    setMicError("");
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(window.location.search);
    const requestedThread = params.get("thread");
    if (params.get("project") && requestedThread && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestedThread)) {
      setThreadId(requestedThread);
    }
    workspaceRequest<Project[]>("projects", undefined, controller.signal)
      .then(items => {
        if (controller.signal.aborted) return;
        setProjects(items);
        const requested = items.find(item => item.id === params.get("project"));
        setProjectId(requested?.id ?? items[0]?.id ?? "");
      })
      .catch((error: Error) => { if (!controller.signal.aborted) setNotice(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    workspaceRequest<Agent[]>("agents", undefined, controller.signal)
      .then(items => {
        if (controller.signal.aborted) return;
        setAgents(items);
        void workspaceRequest<{ agent_id: string | null }>("model-preference", undefined, controller.signal)
          .then(preference => {
            if (!controller.signal.aborted) setDraftAgent(items.find(agent => agent.id === preference.agent_id && agent.available)?.id ?? items.find(agent => agent.available)?.id ?? "default");
          })
          .catch(() => { if (!controller.signal.aborted) setDraftAgent(items.find(agent => agent.available)?.id ?? "default"); });
      })
      .catch((error: Error) => { if (!controller.signal.aborted) setModelError(error.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!projectId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load(initial = false) {
      try {
        if (!initial && document.hidden) return;
        const items = await workspaceRequest<Thread[]>(`projects/${projectId}/threads`, undefined, controller.signal);
        if (!controller.signal.aborted) setThreads(current => [...current.filter(item => !items.some(loaded => loaded.id === item.id)), ...items]);
      } catch (error) {
        if (initial && !controller.signal.aborted) setNotice((error as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 8000);
      }
    }
    void load(true);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [projectId]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        if (document.hidden) return;
        const items = await workspaceRequest<WorkspaceActivity[]>("activity", undefined, controller.signal);
        if (!controller.signal.aborted) setRemoteRuns(items.flatMap(item =>
          item.kind === "agent" && item.status === "running" && item.thread_id ? [item.thread_id] : [],
        ));
      } catch {
        if (!controller.signal.aborted) setRemoteRuns([]);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!threadId) return;
    if (threadId === createdThreadId.current) {
      createdThreadId.current = "";
      return;
    }
    const controller = new AbortController();
    workspaceRequest<History>(`threads/${threadId}`, undefined, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setThreads(current => current.some(item => item.id === result.id) ? current : [result, ...current]);
        setHistories(current => ({ ...current, [threadId]: result }));
        setChatErrors(current => ({ ...current, [threadId]: "" }));
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setChatErrors(current => ({ ...current, [threadId]: error.message }));
      });
    return () => controller.abort();
  }, [threadId]);

  useEffect(() => {
    if (!threadId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (document.hidden) return;
        const result = await workspaceRequest<History>(`threads/${threadId}`, undefined, controller.signal);
        if (!controller.signal.aborted) setHistories(current => {
          const previous = current[threadId];
          return previous && previous.messages.length === result.messages.length && previous.messages.every((message, index) =>
            message.id === result.messages[index].id && message.content === result.messages[index].content
          ) ? current : { ...current, [threadId]: result };
        });
      } catch {
        // Keep the most recent successful history visible while offline.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 8000);
      }
    }
    timer = setTimeout(refresh, 8000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [threadId]);

  function addProject(created: Project) {
    setNotice("");
    setProjects(items => [created, ...items]);
    setThreadId("");
    setProjectId(created.id);
    setRepositoryOpen(true);
    setShowNav(false);
  }

  function setRepositoryOpen(open: boolean) {
    setShowShortcuts(false);
    setRepoPreference(open);
  }

  function selectSurface(key: ShortcutKey) {
    switch (key) {
      case "F":
      case "D":
        setRepoTab(key === "F" ? "files" : "changes");
        setRepositoryOpen(true);
        setShowShortcuts(false);
        break;
      default:
        setActiveSurface(key);
    }
  }

  function resizeFeature(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!bounds) return;
    setFeatureWidth(Math.max(260, Math.min(720, bounds.width - 80, bounds.right - event.clientX)));
  }

  function closeShortcuts() {
    setShowShortcuts(false);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const attached = attachments[draftId] ?? [];
    const text = prompt.trim() || (attached.length ? "Analyze the attached files." : "");
    if (text && !project) { setSetupPrompt("project"); return; }
    if (text && !modelAvailable) { setSetupPrompt("agent"); return; }
    if (!canSend) return;
    const pushToken = pushRequested ? githubPushToken.trim() : "";
    setSetupPrompt(null);
    speech.current?.stop();
    let id = threadId;
    setChatErrors(items => ({ ...items, [draftId]: "" }));
    try {
      if (!id) {
        setCreatingThread(true);
        const title = Array.from(text.replace(/\s+/g, " ")).slice(0, 80).join("");
        const created = await workspaceRequest<Thread>(`projects/${projectId}/threads`, { title, agent_id: draftAgent });
        id = created.id;
        setThreads(items => [created, ...items.filter(item => item.id !== created.id)]);
        setHistories(items => ({ ...items, [id]: { ...created, messages: [] } }));
        setDrafts(items => ({ ...items, [draftId]: "", [id]: prompt }));
        createdThreadId.current = id;
        setThreadId(id);
        setCreatingThread(false);
      }
      setPending(items => ({ ...items, [id]: true }));
      setSendingPrompt(items => ({ ...items, [id]: text }));
      setDrafts(items => ({ ...items, [id]: "" }));
      setGithubPushToken("");
      const startedAt = Date.now();
      setSendingAt(items => ({ ...items, [id]: new Date(startedAt).toISOString() }));
      const activeId = id;
      const controller = new AbortController();
      chatControllers.current[activeId] = controller;
      setStreamingReplies(items => ({ ...items, [activeId]: "" }));
      setAgentEvents(items => ({ ...items, [activeId]: [] }));
      const encoded = await Promise.all(attached.map(item => encodeAttachment(item.file)));
      await streamWorkspaceChat({ conversation_id: activeId, prompt: text, attachments: encoded, ...(pushToken && { github_token: pushToken }) }, chunk => {
        setStreamingReplies(items => ({ ...items, [activeId]: (items[activeId] ?? "") + chunk }));
      }, controller.signal, result => setExecutions(items => ({ ...items, [activeId]: result })),
      event => recordAgentEvent(activeId, event), executionId => setExecutions(items => ({ ...items, [activeId]: { id: executionId, state: "RUNNING", reset_at: null, snoozed: false, reason: "running" } })));
      setRemoteRuns(items => items.filter(item => item !== activeId));
      window.dispatchEvent(new Event("readcode:usage-updated"));
      setRepoRefresh(value => value + 1);
      const result = await workspaceRequest<History>(`threads/${id}`);
      const lastReply = [...result.messages].reverse().find(message => message.role === "assistant");
      if (lastReply) {
        const duration = Date.now() - startedAt;
        setWorkDurations(items => ({ ...items, [lastReply.id]: duration }));
        try { localStorage.setItem(`readcode.workDuration.${lastReply.id}`, String(duration)); } catch { /* Storage is optional. */ }
      }
      setSendingPrompt(items => ({ ...items, [id]: "" }));
      setStreamingReplies(items => ({ ...items, [id]: "" }));
      setHistories(items => ({ ...items, [id]: result }));
      attached.forEach(item => { if (item.preview) URL.revokeObjectURL(item.preview); });
      setAttachments(items => ({ ...items, [draftId]: [], [activeId]: [] }));
    } catch (error) {
      if (id) setDrafts(items => ({ ...items, [id]: text }));
      if (id && id !== draftId && attached.length) setAttachments(items => ({ ...items, [draftId]: [], [id]: attached }));
      if ((error as Error).name !== "AbortError") {
        setChatErrors(items => ({ ...items, [id || draftId]: (error as Error).message }));
      } else {
        setRepoRefresh(value => value + 1);
      }
    } finally {
      if (id) delete chatControllers.current[id];
      if (id) setPending(items => ({ ...items, [id]: false }));
      if (id) setSendingPrompt(items => ({ ...items, [id]: "" }));
      if (id) setSendingAt(items => ({ ...items, [id]: "" }));
      if (id) setStreamingReplies(items => ({ ...items, [id]: "" }));
      if (id) setRemoteRuns(items => items.filter(item => item !== id));
      setCreatingThread(false);
    }
  }

  async function updateTask(agentId: string, status: TaskStatus) {
    if (!thread || savingTask || pending[threadId]) return;
    setSavingTask(true);
    setNotice("");
    try {
      const updated = await workspaceRequest<Thread>(`threads/${thread.id}/task`, { agent_id: agentId, task_status: status });
      setThreads(items => items.map(item => item.id === updated.id ? updated : item));
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setSavingTask(false);
    }
  }


  function renderThreads(items: Thread[]) {
    return (
      <ul className="workspace-list workspace-threads">
        {items.map(item => (
          <li key={item.id}>
            <button className="workspace-thread-button"
              aria-current={item.id === threadId ? "page" : undefined}
              aria-describedby={detailsThreadId === item.id ? "workspace-thread-details" : undefined}
              disabled={creatingThread}
              onPointerEnter={event => { if (event.pointerType === "mouse") openThreadDetails(item.id, event.currentTarget); }}
              onPointerLeave={closeThreadDetails}
              onFocus={event => openThreadDetails(item.id, event.currentTarget, 0)}
              onBlur={closeThreadDetails}
              onClick={() => { closeThreadDetails(); setThreadId(item.id); setShowNav(false); }}
            >
              <AgentAvatar type={item.avatar} size={36} state={replying(item.id) ? "working" : "default"} />
              <span className="workspace-thread-copy"><strong>{item.title}</strong><span className="workspace-thread-preview" data-waiting={!replying(item.id) && item.task_status === "open" && item.preview_role === "assistant"}>
                {replying(item.id) ? "Working on your request…" : item.preview ? `${item.preview_role === "assistant" && item.task_status === "open" ? "Waiting for you · " : ""}${item.preview}` : "Start a conversation"}
              </span></span>
              {(replying(item.id) || item.task_status === "in_progress" || (item.task_status === "open" && item.preview_role === "assistant")) && <span className="workspace-thread-dot" data-state={replying(item.id) || item.task_status === "in_progress" ? "working" : "waiting"} title={replying(item.id) || item.task_status === "in_progress" ? "Working" : "Waiting for you"} aria-label={replying(item.id) || item.task_status === "in_progress" ? "Working" : "Waiting for you"} />}
            </button>
          </li>
        ))}
      </ul>
    );
  }

  const canSend = Boolean(prompt.trim() || attachments[draftId]?.length) && !loading && !creatingThread && !pending[threadId] && !savingTask && (!threadId || history);

  function addToDraft(content: string) {
    const next = prompt ? `${prompt}\n\n${content}` : content;
    if (next.length > 12000 || pending[threadId] || creatingThread) return false;
    setDrafts(items => ({ ...items, [draftId]: next }));
    return true;
  }

  function replyToResponse(message: Message) {
    const excerpt = message.content.trim().slice(0, 1600);
    const quote = excerpt.split("\n").map(line => `> ${line}`).join("\n") + (message.content.trim().length > 1600 ? "\n> …" : "");
    if (!addToDraft(`${quote}\n\n`)) {
      setNotice("Wait for the active reply or shorten your draft before quoting this response.");
      return;
    }
    requestAnimationFrame(() => composerInput.current?.focus());
  }

  return (
    <main className="workspace-shell" data-theme={browserTheme} ref={shell}>
      <aside className="workspace-nav" aria-label="Projects and threads" data-open={showNav}>
        <div className="workspace-nav-heading">
          <strong>Readcode</strong>
          <div className="workspace-nav-history">
            <button type="button" className="workspace-icon" aria-label="Previous thread" title="Previous thread" disabled={navigationIndex <= 0} onClick={() => navigateHistory(-1)}><ArrowLeftIcon size={17} weight="bold" /></button>
            <button type="button" className="workspace-icon" aria-label="Next thread" title="Next thread" disabled={navigationIndex >= navigation.length - 1} onClick={() => navigateHistory(1)}><ArrowRightIcon size={17} weight="bold" /></button>
          </div>
        </div>
        <ProjectSwitcher projects={projects} projectId={projectId} disabled={creatingThread} onChange={id => {
            setProjectId(id);
            setThreadId("");
            setNotice("");
          }} />
        <div className="workspace-sidebar-tools" data-search-open={searchOpen}>
          <button type="button" className="workspace-icon workspace-round-action" aria-label={searchOpen ? "Close thread search" : "Search threads"} title={searchOpen ? "Close search" : "Search threads"} aria-expanded={searchOpen} onClick={() => { if (searchOpen) setSearch(""); setSearchOpen(value => !value); }}><MagnifyingGlassIcon size={18} weight="bold" /></button>
          <input ref={threadSearch} className="workspace-search-input" type="search" aria-label="Search threads" placeholder="Search threads" value={search} disabled={!searchOpen} tabIndex={searchOpen ? 0 : -1} onChange={event => setSearch(event.target.value)} />
          <ProjectSourcePicker open={adding} onOpenChange={setAdding} disabled={loading || creatingThread} portal={shell} onCreated={addProject} />
          <button className="workspace-icon workspace-round-action" disabled={!project || creatingThread} aria-label="New thread" title="New thread" onClick={() => { setThreadId(""); setShowNav(false); }}><NotePencilIcon size={18} weight="bold" /></button>
        </div>
        {loading && <p className="workspace-muted">Loading projects…</p>}
        <div className="workspace-thread-scroll" onScroll={closeThreadDetails}>
          {renderThreads(visibleThreads)}
          {search.trim() && !visibleThreads.length && <p className="workspace-muted">No matching threads.</p>}
        </div>
        <div className="workspace-sidebar-controls">
          <button type="button" className="workspace-user-footer" aria-label={`Open profile and agent setup for ${account?.display_name || account?.email?.split("@")[0] || "your account"}`} onClick={() => { setShowProfile(true); setShowNav(false); }}>
            <span className="workspace-user-footer-avatar"><AgentAvatar type={userAvatar} size={34} /></span>
          </button>
          <button type="button" className="workspace-schedule-sidebar" onClick={() => setScheduleRequest(value => value + 1)}><ClockIcon size={17} weight="bold" aria-hidden="true" /><span>Scheduled Tasks</span></button>
        </div>
      </aside>

      {detailsThread && <div id="workspace-thread-details" className="workspace-thread-details" role="tooltip" style={detailsPosition}>
        <div className="workspace-thread-details-heading"><span className="workspace-thread-details-avatar"><AgentAvatar type={detailsThread.avatar} size={25} /></span><strong>{detailsThread.title}</strong></div>
        <div className="workspace-thread-details-row"><FolderSimpleIcon size={15} aria-hidden="true" /><span>{detailsProject?.name ?? "Project unavailable"}</span></div>
        <div className="workspace-thread-details-row"><GitBranchIcon size={15} aria-hidden="true" /><span title={detailsWorktree && detailsWorktree !== "unavailable" ? detailsWorktree.branch ?? undefined : undefined}>{detailsWorktree === "unavailable" ? "Worktree unavailable" : detailsWorktree?.ready ? detailsWorktree.branch : detailsWorktree ? "Worktree not opened" : "Checking worktree…"}</span></div>
        <div className="workspace-thread-details-row"><CpuIcon size={15} aria-hidden="true" /><span>{detailsAgent ? `${detailsAgent.label} · ${detailsAgent.model}` : detailsThread.agent_id}</span></div>
        <div className="workspace-thread-details-row"><CheckCircleIcon size={15} aria-hidden="true" /><span>{detailsThread.task_status === "in_progress" ? "In progress" : detailsThread.task_status === "done" ? "Done" : "Open"}</span></div>
        <div className="workspace-thread-details-row"><ClockIcon size={15} aria-hidden="true" /><span>Updated {messageTime(detailsThread.updated_at)}</span></div>
      </div>}

      <div className="workspace-frame">
      <header className="workspace-bar">
        <button className="workspace-icon workspace-nav-toggle" aria-label="Toggle threads" aria-expanded={showNav} onClick={() => setShowNav(value => !value)}><SidebarSimpleIcon size={18} /></button>
        <div className="workspace-breadcrumb"><span>{project?.name ?? "Readcode"}</span><span aria-hidden="true">/</span><strong>{thread?.title ?? "New thread"}</strong></div>
        <div className="workspace-bar-panels">
          {desktop && <button type="button" className="workspace-icon workspace-notch-toggle" aria-label="Open Notch" title="Open Notch"
            onClick={() => void desktop.openNotch(projectId || undefined, threadId || undefined).then(opened => {
              if (!opened) setNotice("Universal Notch is still starting. Try again in a moment.");
            }).catch(() => setNotice("Could not open Universal Notch."))}>
            <PictureInPictureIcon size={17} /><span>Open Notch</span>
          </button>}
        </div>
      </header>

      <div className="workspace-layout" style={{ "--workspace-feature-width": `${featureWidth}px` } as CSSProperties}>
        {notice && <p className="workspace-alert workspace-notice" role="alert">{notice}</p>}
        <section className="workspace-chat" aria-label="Coding chat" data-empty={!thread || (history?.messages.length === 0 && !pending[threadId])}>
          {account && <button type="button" className="workspace-identity-pill" aria-label="Open Readcode sidebar" onClick={() => { setShowShortcuts(true); setActiveSurface(null); }}>
            <span className="workspace-identity-pill-avatar"><AgentAvatar type={userAvatar} size={30} /></span>
            <span>Readcode</span>
          </button>}
          {(!thread || (history?.messages.length === 0 && !pending[threadId])) && (
            <div className="workspace-welcome">
              <h1>What should we build in {project?.name ?? "Readcode"}?</h1>
              <p>{project ? `Working in ${project.name}` : "Start by adding a project"}</p>
              {!project && !loading && <button className="workspace-quiet workspace-add-first" onClick={() => setAdding(true)}>Add a project</button>}
            </div>
          )}
          <div className="workspace-messages" aria-live="polite" ref={messages}
            onWheel={event => { if (event.deltaY < 0) { autoScrolling.current = false; followMessages.current = false; } }}
            onTouchStart={() => { autoScrolling.current = false; followMessages.current = false; }}
            onScroll={event => { if (autoScrolling.current) return; const element = event.currentTarget; followMessages.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100; }}>
            {thread && !history && !chatErrors[draftId] && <p className="workspace-muted">Loading the thread…</p>}
              {history?.messages.map(message => message.role === "user" ? (
                <div className="workspace-user-message" key={message.id}>
                  <article id={`message-${message.id}`} className="workspace-message" data-role="user" aria-label="Your message">
                    <div className="workspace-message-text">{message.content}</div>
                  </article>
                  <div className="workspace-user-meta"><time dateTime={message.created_at}>{messageTime(message.created_at)}</time>
                    <div className="workspace-user-actions">
                      <button type="button" aria-label="Edit your message" title="Edit your message" disabled={Boolean(pending[threadId])} onClick={event => { editAnchor.current = event.currentTarget; setEditingMessageId(message.id); setEditedMessage(message.content); setEditError(""); }}><PencilSimpleIcon size={14} /></button>
                      <button type="button" aria-label={copiedMessageId === message.id ? "Copied message" : "Copy your message"} title={copiedMessageId === message.id ? "Copied" : "Copy your message"} onClick={() => void copyMessage(message)}>{copiedMessageId === message.id ? <CheckIcon size={14} /> : <CopyIcon size={14} />}</button>
                      <button type="button" aria-label={copiedLinkId === message.id ? "Copied message link" : "Copy link to message"} title={copiedLinkId === message.id ? "Copied link" : "Copy link to message"} onClick={() => void copyMessageLink(message)}>{copiedLinkId === message.id ? <CheckIcon size={14} /> : <LinkIcon size={14} />}</button>
                    </div>
                  </div>
                </div>
              ) : <div className="workspace-assistant-message" key={message.id}>
                {(workDurations[message.id] > 0 || (history?.messages.at(-1)?.id === message.id && Boolean(agentEvents[threadId]?.length))) && <ResponseProgress active={false} elapsedMs={workDurations[message.id] || (agentEvents[threadId]?.length ? Math.max(0, new Date(agentEvents[threadId].at(-1)?.created_at ?? 0).getTime() - new Date(agentEvents[threadId][0]?.created_at ?? 0).getTime()) : 0)} events={history?.messages.at(-1)?.id === message.id ? agentEvents[threadId] : []} />}
                <article id={`message-${message.id}`} className="workspace-message" data-role="assistant" aria-label="Readcode response"><MessageContent content={message.content} /></article>
                <div className="workspace-assistant-meta">
                  <button type="button" aria-label={copiedMessageId === message.id ? "Copied response" : "Copy response"} title={copiedMessageId === message.id ? "Copied" : "Copy response"} onClick={() => void copyMessage(message)}>{copiedMessageId === message.id ? <CheckIcon size={14} /> : <CopyIcon size={14} />}</button>
                  <button type="button" aria-label="Branch from response" title="Branch from response" disabled={Boolean(branchingMessageId)} onClick={() => void branchFromResponse(message)}><GitForkIcon size={14} /></button>
                  <button type="button" aria-label="Reply to response" title="Reply to response" disabled={Boolean(pending[threadId])} onClick={() => replyToResponse(message)}><ArrowBendUpLeftIcon size={14} /></button>
                  <time dateTime={message.created_at}>{messageTime(message.created_at)}</time>
                </div>
              </div>)}
            {pending[threadId] && sendingPrompt[threadId] && <><article className="workspace-message workspace-message-pending" data-role="user" aria-label="Your message"><div className="workspace-message-text">{sendingPrompt[threadId]}</div></article><div className="workspace-user-meta"><time dateTime={sendingAt[threadId]}>{messageTime(sendingAt[threadId])}</time></div></>}
            {(pending[threadId] || remoteRuns.includes(threadId)) && <ResponseProgress active elapsedMs={sendingAt[threadId] ? workingNow - new Date(sendingAt[threadId]).getTime() : 0} events={agentEvents[threadId]} />}
            {streamingReply && <article className="workspace-message workspace-message-streaming" data-role="assistant" aria-label="Streaming response" aria-live="off"><StreamingMessageContent content={streamingReply} /><span className="workspace-stream-caret" aria-hidden="true" /></article>}
          </div>
          {editingMessage && <aside ref={editPanel} className="workspace-message-edit-panel" role="dialog" aria-label="Edit message" aria-modal="false" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setEditingMessageId(""); } }}>
            <form className="workspace-message-edit" onSubmit={event => { event.preventDefault(); void saveEditedMessage(editingMessage); }}>
              <div className="workspace-message-edit-heading"><span><PencilSimpleIcon size={15} aria-hidden="true" /> Edit message</span><small>Esc to cancel</small></div>
              <textarea aria-label="Edit your message" autoFocus maxLength={12000} value={editedMessage} onChange={event => setEditedMessage(event.target.value)} />
              {editError && <small className="workspace-message-edit-error" role="alert">{editError}</small>}
              <div className="workspace-message-edit-footer"><button type="button" onClick={() => setEditingMessageId("")}>Cancel</button><button type="submit" disabled={!editedMessage.trim() || savingMessage || Boolean(pending[threadId])}>{!savingMessage && <CheckIcon size={15} aria-hidden="true" />}{savingMessage ? "Saving…" : "Save & rerun"}</button></div>
            </form>
          </aside>}
          <form className="workspace-composer" onSubmit={send}>
            {execution && execution.state !== "RUNNING" && !execution.snoozed && <div className="workspace-usage-banner" role="status">
              <strong>{execution.reason === "usage_limit" ? "Usage limit reached" : "Agent paused"}</strong>
              <span>{execution.state === "RESUME_SCHEDULED" && execution.reset_at ? `Resumes ${new Date(execution.reset_at).toLocaleString()}` : execution.reason === "usage_limit" ? "Resume when your provider is available" : "Resume this task when you are ready"}</span>
              <div><button type="button" onClick={() => void controlExecution(execution.state === "RESUME_SCHEDULED" ? "cancel" : "resume")}>{execution.state === "RESUME_SCHEDULED" ? "Cancel auto-resume" : "Resume now"}</button>
                {execution.state === "RESUME_SCHEDULED" && execution.reset_at && <button type="button" onClick={() => void controlExecution("snooze")}>Snooze until reset</button>}</div>
            </div>}
            {chatErrors[draftId] && <p className="workspace-alert" role="alert">{chatErrors[draftId]}</p>}
            {micError && <p className="workspace-alert" role="alert">{micError}</p>}
            {setupPrompt && <div className="workspace-setup-popup" role="alert" aria-live="assertive">
              <span className="workspace-setup-avatar"><AgentAvatar type={thread?.avatar ?? "clover"} size={48} state="working" /></span>
              <div className="workspace-setup-copy"><strong>Agent setup required</strong><span>{setupPrompt === "project" ? "Choose a project or Git repository to get started." : "Choose an available model to send your message."}</span></div>
              <button type="button" className="workspace-setup-action" onClick={() => {
                if (setupPrompt === "project") setAdding(true);
                else setModelPickerRequest(value => value + 1);
                setSetupPrompt(null);
              }}>{setupPrompt === "project" ? "Add project" : "Choose model"}</button>
              <button type="button" className="workspace-setup-close" aria-label="Dismiss setup notice" onClick={() => setSetupPrompt(null)}>×</button>
            </div>}
            <div className="workspace-composer-box">
              {Boolean(attachments[draftId]?.length) && <div className="workspace-attachment-list" aria-label="Attached files">{attachments[draftId].map((item, index) => <div className="workspace-attachment-card" key={`${item.file.name}-${index}`} title={item.file.name}>
                {item.preview ? <span className="workspace-attachment-thumbnail" role="img" aria-label={item.file.name} style={{ backgroundImage: `url("${item.preview}")` }} /> : <span className="workspace-attachment-file"><FilesIcon size={21} aria-hidden="true" /><small>{item.file.name.split(".").pop()?.toUpperCase()}</small></span>}
                {!item.preview && <span className="workspace-attachment-name">{item.file.name}</span>}
                <button type="button" aria-label={`Remove ${item.file.name}`} onClick={() => { if (item.preview) URL.revokeObjectURL(item.preview); setAttachments(items => ({ ...items, [draftId]: (items[draftId] ?? []).filter((_, position) => position !== index) })); }}><XIcon size={13} weight="bold" /></button>
              </div>)}</div>}
              <textarea ref={composerInput} aria-label="Message" value={prompt} maxLength={12000} rows={2} placeholder="Ask anything about your project" disabled={loading || creatingThread || (Boolean(thread) && !history) || pending[threadId]} onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
              }} onChange={event => {
                const value = event.target.value;
                setDrafts(items => ({ ...items, [draftId]: value }));
              }} />
              {pushRequested && <label className="workspace-push-token-field">Git host token for this push (optional when connected)
                <input type="password" autoComplete="off" maxLength={255} value={githubPushToken} disabled={Boolean(pending[threadId])} onChange={event => setGithubPushToken(event.target.value)} placeholder="Repository write token" />
                <small>Used for this turn only. A connected account is used when this is empty.</small>
              </label>}
              <div className="workspace-composer-tools">
                <input ref={attachmentInput} type="file" className="workspace-attachment-input" aria-label="Choose a file to attach" accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.txt,.md,.json,.js,.jsx,.ts,.tsx,.css,.html,.py,.yaml,.yml,.csv,.xml,.svg,.log" onChange={event => { void attachLocalFile(event.target.files?.[0]); event.target.value = ""; }} />
                <button className="workspace-icon workspace-attach" type="button" aria-label="Attach a file" title="Attach a file" disabled={loading || creatingThread || Boolean(pending[threadId])} onClick={() => attachmentInput.current?.click()}><PaperclipIcon size={18} weight="bold" /></button>
                <ModelPicker agents={agents} error={modelError} selectedId={agentId} providerFilter={providerFilter} openRequest={modelPickerRequest} locked={creatingThread || savingTask || Boolean(pending[threadId])} onManageAgents={() => setShowProfile(true)} onConnected={() => {
                  void workspaceRequest<Agent[]>("agents").then(setAgents).catch((reason: Error) => setModelError(reason.message));
                }} onSelect={(id, scope) => {
                  if (scope === "all") {
                    void workspaceRequest("model-preference", { agent_id: id }).then(() => {
                      setDraftAgent(id);
                      setThreads(items => items.map(item => ({ ...item, agent_id: id })));
                      setHistories(items => Object.fromEntries(Object.entries(items).map(([key, value]) => [key, { ...value, agent_id: id }])));
                    }).catch((reason: Error) => setModelError(reason.message));
                  } else if (thread) {
                    if (id !== thread.agent_id) void updateTask(id, thread.task_status);
                  } else setDraftAgent(id);
                }} />
                {listening && <span className="workspace-listening" role="status">Listening…</span>}
                <button className="workspace-microphone" type="button" aria-label={listening ? "Stop voice input" : "Start voice input"} aria-pressed={listening} title={listening ? "Stop listening" : "Speak your message"} disabled={!project || creatingThread || Boolean(pending[threadId])} onClick={toggleMicrophone}>{listening ? <StopIcon size={15} weight="fill" /> : <MicrophoneIcon size={17} weight="bold" />}</button>
                <button className="workspace-send" type={threadPending ? "button" : "submit"} aria-label={threadPending ? "Stop agent" : "Send message"} title={threadPending ? "Stop agent" : "Send message"} disabled={!threadPending && !canSend} onClick={threadPending ? () => stopAgent(threadId) : undefined}>
                  <span className="t-icon-swap" data-state={threadPending ? "b" : "a"} aria-hidden="true"><span className="t-icon" data-icon="a"><ArrowUpIcon size={17} weight="bold" /></span><span className="t-icon" data-icon="b"><StopIcon size={16} weight="fill" /></span></span>
                </button>
              </div>
            </div>
          </form>
          <ScheduledTasks projects={projects} agents={agents ?? []} selectedProject={projectId} selectedAgent={agentId} prompt={prompt} openRequest={scheduleRequest} portal={shell}
            onManageAgents={() => setShowProfile(true)} onRefreshAgents={() => { void workspaceRequest<Agent[]>("agents").then(setAgents).catch((reason: Error) => setModelError(reason.message)); }}
            onOpenThread={(project, thread) => { setProjectId(project); setThreadId(thread); }} />
        </section>

        {project && <div className="workspace-repo-slot" hidden={!showRepo}>
          <button type="button" className="workspace-icon workspace-repo-back" aria-label="Back to shortcuts" title="Back to shortcuts" onClick={() => { setRepoPreference(false); setShowShortcuts(true); setActiveSurface(null); }}><ArrowLeftIcon size={17} /></button>
          <RepositoryPanel key={thread?.id ?? project.id} project={project} threadId={thread?.id} refreshKey={repoRefresh} tab={repoTab} onTabChange={setRepoTab} onConnect={updated => {
            setProjects(items => items.map(item => item.id === updated.id ? updated : item));
          }} onAttach={({ path, content }) => {
            if (!addToDraft(`File: ${path}\n\n${content}`)) {
              setChatErrors(items => ({ ...items, [threadId]: "Wait for the active reply or shorten the draft before adding the file." }));
            }
          }} />
        </div>}
        <ShortcutGuide open={showShortcuts} active={activeSurface} onClose={closeShortcuts} onBack={() => setActiveSurface(null)} onSelect={selectSurface} hasProject={Boolean(project)} onOpenRepository={() => setRepositoryOpen(true)} actions={project && <WorkspaceActions key={thread?.id ?? project.id} project={project} threadId={threadId} portal={shell} agentId={agentId} modelAvailable={Boolean(modelAvailable)} onAttach={addToDraft} sidebar />} onOpenNotch={() => {
          if (!desktop) { setNotice(notchDesktopNotice); return; }
          void desktop.openNotch(projectId || undefined, threadId || undefined).then(opened => {
            if (!opened) setNotice("Universal Notch is still starting. Try again in a moment.");
          }).catch(() => setNotice("Could not open Universal Notch."));
        }} overview={<div className="workspace-guide" aria-label="Workspace navigation">
          <div className="workspace-guide-section-heading"><span>Workspace</span></div>
          <div className="workspace-guide-steps" role="group" aria-label="Workspace steps">
            <button type="button" aria-label="Project" title="Project" onClick={() => setAdding(true)}><span className="workspace-guide-step-icon"><FolderSimpleIcon size={20} aria-hidden="true" /></span><strong>Project</strong></button>
            <button type="button" aria-label="Thread" title="Thread" onClick={() => { setThreadId(""); setShowNav(false); }}><span className="workspace-guide-step-icon"><NotePencilIcon size={20} aria-hidden="true" /></span><strong>Thread</strong></button>
            <button type="button" aria-label="Files" title="Files" disabled={!thread} onClick={() => selectSurface("F")}><span className="workspace-guide-step-icon"><FilesIcon size={20} aria-hidden="true" /></span><strong>Files</strong></button>
            <button type="button" aria-label="Changes" title="Changes" disabled={!thread} onClick={() => selectSurface("D")}><span className="workspace-guide-step-icon"><GitBranchIcon size={20} aria-hidden="true" /></span><strong>Changes</strong></button>
            <button type="button" aria-label="Checkpoints" title="Checkpoints" disabled={!thread} onClick={() => { setRepoTab("checkpoints"); setRepositoryOpen(true); setShowShortcuts(false); }}><span className="workspace-guide-step-icon"><CheckCircleIcon size={20} aria-hidden="true" /></span><strong>Checkpoints</strong></button>
          </div>
        </div>} usage={<SidebarUsage agent={selectedAgent} />}>
          {showShortcuts && (activeSurface === "B" || activeSurface === "M") && (
            <WorkspacePreview key={activeSurface} device={activeSurface === "M"} />
          )}
          {showShortcuts && (activeSurface === "P" || activeSurface === "L") && (
            <WorkspacePullRequests key={`${activeSurface}:${projectId}:${threadId}`} projectId={projectId} threadId={threadId}
              linked={activeSurface === "L"} modelAvailable={Boolean(modelAvailable)} />
          )}
          {showShortcuts && activeSurface === "S" && (
            <WorkspaceSideChat key={threadId} threadId={threadId} agentId={agentId} modelAvailable={Boolean(modelAvailable)} />
          )}
          {showShortcuts && activeSurface === "T" && (
            <WorkspaceTerminal key={threadId || projectId} open projectId={projectId} threadId={threadId} onClose={() => setActiveSurface(null)} />
          )}
        </ShortcutGuide>
        {(showRepo || (showShortcuts && activeSurface)) && <div
          className="workspace-feature-resize"
          role="separator"
          aria-label="Resize feature sidebar"
          aria-orientation="vertical"
          aria-valuemin={260}
          aria-valuemax={720}
          aria-valuenow={featureWidth}
          tabIndex={0}
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault(); }}
          onPointerMove={resizeFeature}
          onPointerUp={event => event.currentTarget.releasePointerCapture(event.pointerId)}
          onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); setFeatureWidth(width => Math.max(260, Math.min(720, width + (event.key === "ArrowLeft" ? 24 : -24)))); } }}
        />}
        <ProfileDialog open={showProfile} onOpenChange={setShowProfile} portal={shell} account={account} onProfileSaved={setAccount} onAgentCreated={connected => {
          const ids = new Set(connected.map(agent => agent.id));
          setAgents(current => [...(current ?? []).filter(item => !ids.has(item.id)), ...connected]);
          setProviderFilter(connected[0]?.provider ?? null);
          setShowProfile(false);
          setModelPickerRequest(value => value + 1);
        }} />
      </div>
      </div>
    </main>
  );
}
