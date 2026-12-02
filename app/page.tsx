"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Key, Monitor, Notebook } from "@phosphor-icons/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./landing.css";
import "./workspace-demo.css";
import WorkspaceDemo from "@/components/preview/WorkspaceDemo";
import GettingStarted from "@/components/preview/GettingStarted";
import { GithubStar, ReadcodeLogo } from "@/components/ui";
import { AgentAvatar, type AgentShape } from "@/components/ui/AgentAvatar";
import { brand, nav, navCta, hero, faq, footer } from "./content";

function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    gsap.registerPlugin(ScrollTrigger);
    const motion = gsap.matchMedia();
    motion.add(
      "(prefers-reduced-motion: no-preference)",
      () => {
        const revealDefaults = {
          ease: "power3.out",
          clearProps: "opacity,transform",
        };

        gsap
          .timeline({ defaults: revealDefaults })
          .from(
            ".hero .availability, .hero h1, .hero .sub, .hero .actions, .hero .hint",
            { y: 16, opacity: 0, duration: 0.62, stagger: 0.06 },
          )
          .from(".hero .rc-scene", { y: 44, opacity: 0, duration: 0.86 }, 0.16);

        gsap.utils.toArray<HTMLElement>(".rv").forEach((element) => {
          gsap.from(element, {
            ...revealDefaults,
            opacity: 0,
            y: 28,
            duration: 0.68,
            scrollTrigger: {
              trigger: element,
              start: "top bottom",
              once: true,
            },
          });
        });

        gsap.from(".bot-job", {
          ...revealDefaults,
          y: 12,
          opacity: 0,
          duration: 0.48,
          stagger: 0.055,
          scrollTrigger: {
            trigger: ".bot-jobs-grid",
            start: "top 96%",
            once: true,
          },
        });

        gsap.from(".faq-pookie-entrance", {
          y: -72,
          opacity: 0,
          scale: 0.85,
          duration: 0.9,
          ease: "back.out(1.7)",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".faq-showcase",
            start: "top 78%",
            once: true,
          },
        });
      },
      root,
    );
    return () => motion.revert();
  }, []);
  return ref;
}

const modelProviders = [
  { name: "OpenAI", logo: "openai" },
  { name: "Claude", logo: "claude-color" },
  { name: "Gemini", logo: "gemini-color" },
  { name: "Grok", logo: "grok" },
  { name: "DeepSeek", logo: "deepseek-color" },
  { name: "Qwen", logo: "qwen-color" },
];
const modelTape = [...modelProviders, { name: "OpenCode", logo: "opencode" }];

function ModelRow() {
  return (
    <div className="wrap model-row rv">
      <span>bring your model</span>
      <ul aria-label="Model options">
        {modelProviders.map(({ name, logo }) => (
          <li key={name}>
            <Image
              className="model-logo"
              src={`/landing/providers/${logo}.png`}
              alt=""
              width={18}
              height={18}
            />
            {name}
          </li>
        ))}
        <li>
          <a href="#models">
            or use your own API key <span aria-hidden="true">↗</span>
          </a>
        </li>
      </ul>
    </div>
  );
}

function ModelTape() {
  const track = useRef<HTMLDivElement>(null);
  const tween = useRef<gsap.core.Tween | null>(null);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)", () => {
      tween.current = gsap.to(track.current, {
        xPercent: -100 / 3,
        duration: 28,
        ease: "none",
        repeat: -1,
        paused: pausedRef.current,
      });
      return () => {
        tween.current = null;
      };
    });
    return () => motion.revert();
  }, []);
  function toggle() {
    pausedRef.current = !pausedRef.current;
    tween.current?.paused(pausedRef.current);
    setPaused(pausedRef.current);
  }
  return (
    <section className="model-showcase" id="models">
      <div className="wrap">
        <h2 className="rv">
          bring the AI
          <br />
          you already use.
        </h2>
      </div>
      <div className="model-tape" aria-label="Models and endpoints">
        <div className="model-tape-track" ref={track}>
          {[0, 1, 2].map((copy) => (
            <div className="model-tape-set" key={copy} aria-hidden={copy !== 0}>
              {modelTape.map(({ name, logo }) => (
                <span className="model-tape-item" key={name}>
                  <i aria-hidden="true">
                    <Image
                      className="model-logo"
                      src={`/landing/providers/${logo}.png`}
                      alt=""
                      width={20}
                      height={20}
                    />
                  </i>
                  {name}
                </span>
              ))}
              <span className="model-tape-item">
                <i aria-hidden="true"><Key size={20} /></i>
                Your API key
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="model-copy wrap">
        <p>Pick a configured model for each thread.</p>
        <p>Open Usage to see reported tokens and estimated cost by model.</p>
        <div>
          <p>Bring your own API key through the backend configuration.</p>
          <button type="button" onClick={toggle}>
            {paused ? "play the tape" : "pause the tape"}
          </button>
        </div>
      </div>
    </section>
  );
}

function SleepingDuck() {
  return (
    <div className="pricing-duck" aria-hidden="true">
      <span className="duck-z duck-z-one">z</span>
      <span className="duck-z duck-z-two">z</span>
      <svg className="duck-sprite" viewBox="-2 -3 38 24" shapeRendering="crispEdges">
        <path
          d="M24 0H26V1H27V2H28V5H29V7H30V11H32V12H33V13H34V15H29V16H27V17H25V18H18V17H14V18H13V19H11V20H1V19H0V13H1V11H2V10H3V9H5V8H12V7H13V6H14V5H15V4H17V3H20V2H23V1H24Z"
          fill="#252e39"
        />
        <path
          d="M24 1H26V2H27V5H28V7H29V14H28V15H26V16H25V17H18V16H16V15H15V16H14V14H13V16H12V18H11V19H1V13H2V11H3V10H5V9H12V10H13V8H14V7H15V6H17V5H20V4H23V3H24Z"
          fill="#fffaf0"
        />
        <path d="M27 5H28V7H29V14H28V15H26V16H25V17H18V16H24V15H25V14H27ZM1 18H11V19H1Z" fill="#f1e5d2" />
        <path d="M20 12H24V13H20ZM24 13H26V14H24Z" fill="#252e39" />
        <path d="M29 12H32V13H33V14H29ZM28 14H29V15H28ZM3 16H6V17H7V19H1V18H2V17H3Z" fill="#f4a23e" />
        <path d="M1 16H3V17H1ZM7 16H9V17H7Z" fill="#e99dab" />
        <path className="duck-eyes-asleep" d="M2 15H4V16H2ZM7 15H9V16H7Z" fill="#252e39" />
        <path className="duck-eyes-awake" d="M2 14H3V16H2ZM7 14H8V16H7Z" fill="#252e39" />
      </svg>
      <span className="duck-heart" />
    </div>
  );
}

const priceFeatures = [
  [
    "Project workspaces",
    "AI conversation through your configured provider",
    "No trial timer",
  ],
  [
    "Everything in free",
    "Planned always-on cloud workspace",
    "Planned scheduled routines",
    "Planned remote access",
  ],
  [
    "Everything in plus",
    "Planned larger workloads",
    "Planned priority capacity",
    "Planned work license",
  ],
];

function PricingShowcase() {
  const [yearly, setYearly] = useState(false);
  const paidTierNote = yearly ? "a month, billed yearly" : "a month, concept price";
  const tiers = [
    {
      name: "free",
      desc: "Explore Readcode on your own projects.",
      price: "$0",
      note: "forever. no card needed.",
      action: "explore the preview",
      href: "#demo",
    },
    {
      name: "plus",
      desc: "A planned home for work that keeps going.",
      price: yearly ? "$7" : "$10",
      note: paidTierNote,
      action: "see the roadmap",
      href: "#faq",
    },
    {
      name: "pro",
      desc: "Planned capacity for heavier work.",
      price: yearly ? "$15" : "$20",
      note: paidTierNote,
      action: "see the roadmap",
      href: "#faq",
    },
  ];
  return (
    <section
      className="pricing-showcase wrap"
      id="pricing"
      aria-labelledby="pricing-title"
    >
      <div className="pricing-heading">
        <h2 className="rv" id="pricing-title">
          start free. grow with
          <br />
          your projects.
        </h2>
        <div className="pricing-switch" aria-label="Billing example">
          <button
            className={!yearly ? "active" : ""}
            aria-pressed={!yearly}
            onClick={() => setYearly(false)}
          >
            monthly
          </button>
          <button
            className={yearly ? "active" : ""}
            aria-pressed={yearly}
            onClick={() => setYearly(true)}
          >
            yearly <span>up to 30% off</span>
          </button>
        </div>
      </div>
      <div className="pricing-grid">
        {tiers.map((tier, index) => (
          <article className="pricing-card rv" key={tier.name}>
            {index === 0 && <SleepingDuck />}
            <div className="pricing-landscape" aria-hidden="true" />
            <div className="pricing-card-content">
              <h3>{tier.name}</h3>
              <p className="pricing-description">{tier.desc}</p>
              <div className="pricing-amount">
                <strong>{tier.price}</strong>
                <span>{tier.note}</span>
              </div>
              <a className="pricing-action" href={tier.href}>
                {tier.action}
              </a>
              <ul>
                {priceFeatures[index].map((feature) => (
                  <li key={feature}>
                    <span>✓</span>
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
      <p className="pricing-disclaimer">
        Plus and Pro prices show a design concept. Paid plans are not available
        yet.
      </p>
    </section>
  );
}

const botJobs = [
  { title: "project source", body: "Start empty, import a folder, or clone a public repository." },
  { title: "task thread", body: "Name the change, pick a model and keep its replies with the task." },
  { title: "file editor", body: "Open a file in the worktree for this thread, make an edit and save it." },
  { title: "diff and checkpoints", body: "Compare your edit with the last commit and save a version to return to." },
  { title: "pull request review", body: "Link a pull request to inspect the patch, comments and checks." },
  { title: "desktop notch", body: "See a model request finish or approve a suggested action from the notch." },
];
const jobShapes: AgentShape[] = [
  "ghost",
  "flower",
  "star",
  "clover",
  "hexagon",
  "square",
];
const placeShapes: Record<string, AgentShape> = {
  Scout: "ghost",
  Builder: "star",
  Reviewer: "flower",
  Readcode: "clover",
  You: "square",
  Planner: "hexagon",
};

function BotJobsShowcase() {
  return (
    <section className="bot-jobs wrap" aria-labelledby="bot-jobs-title">
      <p className="bot-jobs-intro rv">
        Bring your project into Readcode.{" "}
        <span className="bot-intro-roster" aria-hidden="true">
          <AgentAvatar type="ghost" size={36} seed={0.2} />
          <AgentAvatar type="mech" size={36} seed={0.5} />
          <AgentAvatar type="clover" size={36} seed={0.8} />
        </span>{" "}
        Open a thread{" "}
        <span className="bot-intro-icon bot-intro-screen" aria-hidden="true">
          <Monitor weight="duotone" />
        </span>{" "}
        for the change and keep the diff{" "}
        <span className="bot-intro-icon bot-intro-notes" aria-hidden="true">
          <Notebook weight="duotone" />
        </span>{" "}
        beside the conversation.
      </p>
      <div className="bot-jobs-scene rv">
        <article className="bot-jobs-card">
          <h2 id="bot-jobs-title">inside your workspace.</h2>
          <p className="bot-jobs-subtitle">
            Follow a change from the first question to the version you keep.
          </p>
          <div className="bot-jobs-grid">
            {botJobs.map((job, index) => (
              <div className="bot-job" key={job.title}>
                <span className="bot-job-avatar" aria-hidden="true">
                  <AgentAvatar
                    type={jobShapes[index]}
                    size={36}
                    seed={index / botJobs.length}
                  />
                </span>
                <div>
                  <h3>{job.title}</h3>
                  <p>{job.body}</p>
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}

const showcaseAvatars = {
  nova: { type: "square", seed: 0.24 },
  rivet: { type: "orange", seed: 0.48 },
  echo: { type: "star", seed: 0.72 },
  juno: { type: "flower", seed: 0.96 },
} satisfies Record<string, { type: AgentShape; color?: string; seed: number }>;

function ShowcaseAvatar({ bot, size }: { bot: keyof typeof showcaseAvatars; size: number }) {
  return (
    <span className="showcase-avatar" aria-hidden="true">
      <AgentAvatar {...showcaseAvatars[bot]} size={size} />
    </span>
  );
}

function ManyBotsShowcase() {
  return (
    <section className="many-bots wrap" aria-labelledby="many-bots-title">
      <div className="many-bots-heading rv">
        <h2 id="many-bots-title">
          one task,
          <br className="many-bots-break" /> from branch to review.
        </h2>
        <p>Keep the conversation, the files you edit and the version you want to keep together in one thread.</p>
      </div>
      <div className="many-bots-grid">
        <article className="many-bot-card rv">
          <h3>give the task a branch</h3>
          <p>Open a worktree from the thread. Edits to the activity filter stay on its branch while you work on something else.</p>
          <div className="bot-computer-preview">
            <div className="bot-preview-top"><ShowcaseAvatar bot="nova" size={22} /><b>activity-app</b><span className="live-badge"><i /> worktree open</span></div>
            <code className="browser-address">Files / app</code>
            <div className="flight-title"><b>Pending approvals filter</b><span>Files</span></div>
            <div className="flight-row"><b>feed.tsx</b><span>Activity list</span></div>
            <div className="flight-row"><b>activity.ts</b><span>Status types</span></div>
          </div>
        </article>
        <article className="many-bot-card rv">
          <h3>choose a model per thread</h3>
          <p>Use a configured provider or connect your own endpoint. Open Side Chat for a question you want to keep out of the main discussion.</p>
          <div className="routine-preview">
            <div className="routine-prompt">Which activity status needs a decision?</div>
            <div className="routine-row"><ShowcaseAvatar bot="juno" size={24} /><div><b>Main thread</b><code>Build the Pending view</code></div></div>
            <div className="routine-row"><ShowcaseAvatar bot="nova" size={24} /><div><b>Side Chat</b><code>Check the status names</code></div></div>
          </div>
        </article>
        <article className="many-bot-card rv">
          <h3>save a point you can return to</h3>
          <p>Read the diff before saving a checkpoint. You can restore a checkpoint into a clean worktree and review the staged changes.</p>
          <div className="memory-preview">
            <div className="memory-heading"><ShowcaseAvatar bot="nova" size={22} /><b>Filter checkpoints</b><code>2 saved</code></div>
            <div className="memory-list"><div><p><mark>Add the Pending filter</mark></p><code>app/feed.tsx</code></div><div><p>Show all activities</p><code>Starting version</code></div></div>
          </div>
        </article>
        <article className="many-bot-card rv">
          <h3>review a pull request in context</h3>
          <p>Link a pull request to the thread. Inspect changed files, review comments and published checks alongside the task that prompted them.</p>
          <div className="group-preview">
            <div className="group-heading"><b>Pending filter</b><code>Linked PR #12</code></div>
            <div className="group-message"><ShowcaseAvatar bot="rivet" size={24} /><div><b>Files</b><p>app/feed.tsx · show pending requests</p></div></div>
            <div className="group-message"><ShowcaseAvatar bot="echo" size={24} /><div><b>Review comment</b><p>What should the list show when all requests are resolved?</p></div></div>
            <div className="group-message"><ShowcaseAvatar bot="juno" size={24} /><div><b>Published checks</b><p>Type check passed</p></div></div>
          </div>
        </article>
      </div>
    </section>
  );
}

const workspacePlaces = [
  {
    title: "in your projects",
    body: "Keep each project, question, and next step together in one clear workspace.",
    href: "#demo",
    action: "explore the workspace",
    host: "Project workspace",
    detail: "Your work stays in context",
    status: "Ready",
    tone: "blue",
    updates: [
      ["Scout", "Imported activity-app", "9:12"],
      ["Builder", "Opened filter thread", "9:08"],
      ["Reviewer", "Checked the changes", "8:45"],
    ],
  },
  {
    title: "in every conversation",
    body: "Ask a coding question and keep the answer close to the work it belongs to.",
    href: "#models",
    action: "see how it works",
    host: "Project conversation",
    detail: "Pick up where you left off",
    status: "Active",
    tone: "green",
    updates: [
      ["Readcode", "Found the pending status", "9:14"],
      ["You", "Which status needs approval?", "9:11"],
      ["Readcode", "Explained the filter", "9:06"],
    ],
  },
  {
    title: "in the desktop notch",
    body: "Follow model requests, review suggested actions and return to the same thread from the desktop notch.",
    href: "#faq",
    action: "read the details",
    host: "Desktop activity",
    detail: "You make the next move",
    status: "Preview",
    tone: "orange",
    updates: [
      ["Planner", "Requested a status check", "9:17"],
      ["Scout", "Reviewed the action", "9:12"],
      ["Readcode", "Git status check finished", "9:05"],
    ],
  },
];

function WorkspacePlaces() {
  return (
    <section
      className="workspace-places wrap"
      id="features"
      aria-labelledby="workspace-places-title"
    >
      <h2 className="rv" id="workspace-places-title">
        where your work lives.
      </h2>
      <div className="places-grid">
        {workspacePlaces.map((place, index) => (
          <article className="place-card rv" key={place.title}>
            <div className="place-visual" aria-hidden="true">
              <div className="place-activity">
                {place.updates.map(([name, note, time], row) => (
                  <div className="place-update" key={name + note}>
                    <AgentAvatar
                      type={placeShapes[name]}
                      size={32}
                      seed={(index * 3 + row) / 9}
                    />
                    <span className="place-update-copy">
                      <b>{name}</b>
                      <small>{note}</small>
                    </span>
                    <time>{time}</time>
                  </div>
                ))}
                <div className="place-host">
                  <span className="place-host-icon">▣</span>
                  <span>
                    <b>{place.host}</b>
                    <small>{place.detail}</small>
                  </span>
                  <em className={`place-state ${place.tone}`}>
                    {place.status}
                  </em>
                </div>
              </div>
            </div>
            <h3>{place.title}</h3>
            <p>{place.body}</p>
            <a href={place.href}>
              {place.action} <span aria-hidden="true">→</span>
            </a>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function Landing() {
  const ref = useReveal();
  const [platformMenuOpen, setPlatformMenuOpen] = useState(false);
  return (
    <div className="lp" ref={ref}>
      <header className="bar">
        <Link className="logo" href="/">
          <ReadcodeLogo />
          {brand.name}
        </Link>
        <nav aria-label="main">
          {nav.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
          <Link className="pill dark" href={navCta.href}>
            {navCta.label}
          </Link>
        </nav>
      </header>

      <main>
        <section className="hero wrap">
          <div className="availability">
            <span className="availability-prefix">available on</span>
            <span className="os-label">
              <Image src="/landing/macos.svg" alt="" width={14} height={14} loading="eager" />
              macos
            </span>
            <span className="availability-dot" aria-hidden="true" />
            <span className="os-label">
              <Image src="/landing/windows.svg" alt="" width={14} height={14} loading="eager" />
              windows
            </span>
            <span className="availability-dot" aria-hidden="true" />
            <span className="os-label">
              <Image src="/landing/linux.svg" alt="" width={14} height={14} loading="eager" />
              linux
            </span>
          </div>
          <h1 aria-label={hero.title}>
            <span>from idea to</span>
            <span className="hero-code-line">
              <span className="hero-bunny" aria-hidden="true">
                <svg
                  className="headline-mark"
                  viewBox="0 0 20 22"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  <path
                    d="M4 0h3v1h1v2h1v2h1v1h1V5h1V3h1V2h1V1h3v1h1v1h1v4h-1v1h-3v1h-2v1h2v1h1v1h1v1h1v2h1v5h-1v1h-1v1H2v-1H1v-1H0v-5h1v-2h1v-2h1v-1h1v-1h2V9H4V8H3V7H2V3h1V1h1z"
                    fill="#fff"
                    stroke="#171717"
                    strokeWidth="0.65"
                    strokeLinejoin="miter"
                  />
                  <path d="M4 2h2v1h1v3h1v2H6V7H5V6H4zM14 3h2v1h1v2h-1v1h-3V6h1zM5 10h10v1h1v1h1v2h1v5h-1v1H2v-1H1v-5h1v-2h1v-1h2z" fill="#fff" />
                  <path d="M4 4h1v1h1v2h1v1H6V7H5V6H4zM14 5h2v1h-1v1h-2V6h1zM3 15h3v1H3zM14 15h3v1h-3z" fill="#e9a4a2" />
                  <path d="M3 19h14v1H3z" fill="#e8e5e5" />
                  <g className="bunny-eyes-open" fill="#171717">
                    <path d="M5 11h1v2H4v-1h1zM15 11h1v2h-2v-1h1z" />
                  </g>
                  <g className="bunny-eyes-closed" fill="#171717">
                    <path d="M4 13h2v1H4zM14 13h2v1h-2z" />
                  </g>
                  <path d="M8 13h4v1h-1v1H9v-1H8z" fill="#171717" />
                </svg>
                <span className="bunny-zzz">
                  <span>z</span>
                  <span>z</span>
                  <span>z</span>
                </span>
              </span>
              <span>code</span>
            </span>
          </h1>
          <p className="sub hero-agent-copy">
            <span className="hero-copy-line">
              {hero.subStart}{" "}
              <span className="hero-agent-chip"><Image src="/landing/providers/openai.png" alt="" width={14} height={14} />OpenAI</span>,{" "}
              <span className="hero-agent-chip"><Image src="/landing/providers/claude-color.png" alt="" width={14} height={14} />claude</span>,{" "}
              <span className="hero-agent-chip"><Image src="/landing/providers/gemini-color.png" alt="" width={14} height={14} />gemini</span>{" or "}
              <span className="hero-agent-chip"><Image src="/landing/providers/grok.png" alt="" width={14} height={14} />grok</span>{" "}
              {hero.subEnd}
            </span>
            <span className="hero-copy-line">{hero.subDetail}</span>
          </p>
          <div className="actions">
            <div className="primary-split">
              <a className="pill dark" href={hero.primary.href}>
                <Image
                  src="/landing/windows.svg"
                  alt=""
                  width={16}
                  height={16}
                />
                {hero.primary.label}
              </a>
              <button
                className="split-toggle"
                type="button"
                aria-label="More preview options"
                aria-expanded={platformMenuOpen}
                onClick={() => setPlatformMenuOpen((open) => !open)}
              >
                <Image
                  src="/landing/chevron.svg"
                  alt=""
                  width={15}
                  height={15}
                />
              </button>
              {platformMenuOpen && (
                <div className="platform-menu">
                  <b>Current preview</b>
                  <a href="#demo" onClick={() => setPlatformMenuOpen(false)}>
                    Browser preview
                  </a>
                  <a href="#models" onClick={() => setPlatformMenuOpen(false)}>
                    Model options
                  </a>
                </div>
              )}
            </div>
            <div className="github-star-wrapper">
              <span className="github-star-badge" aria-hidden="true">
                <GithubStar className="github-star-svg" />
              </span>
              <a
                className="pill github-link"
                href={hero.secondary.href}
                target="_blank"
                rel="noreferrer"
              >
                {hero.secondary.label}
              </a>
            </div>
          </div>
          <p className="hint">{hero.hint}</p>
          <WorkspaceDemo />
        </section>

        <ModelRow />
        <BotJobsShowcase />
        <ManyBotsShowcase />

        <WorkspacePlaces />

        <ModelTape />
        <PricingShowcase />

        <GettingStarted />

        <section
          className="wrap faq-showcase"
          id="faq"
          aria-labelledby="faq-title"
        >
          <div className="faq-intro rv">
            <h2 id="faq-title">questions.</h2>
            <p>
              Stuck on something else? Explore the{" "}
              <a
                href="https://github.com/saksham-rathore/Readcode"
                target="_blank"
                rel="noreferrer"
              >
                project repository
              </a>
              .
            </p>
            <div className="faq-mech" aria-hidden="true">
              <div className="faq-pookie-entrance">
                <Image
                  className="faq-pookie"
                  src="/landing/faq-pookie.svg"
                  alt=""
                  width={28}
                  height={30}
                  unoptimized
                />
                <span className="faq-hearts">
                  {[0, 1, 2].map((heart) => (
                    <svg key={heart} className="faq-heart" viewBox="0 0 12 11" shapeRendering="crispEdges">
                      <path d="M1 1h3v1h2V1h3v1h1v4H9v1H8v1H7v1H5V8H4V7H3V6H2V5H1z" fill="#db2635" />
                    </svg>
                  ))}
                </span>
              </div>
              <span className="faq-pookie-line" />
            </div>
          </div>
          <div className="faq-accordion rv">
            {faq.map((f) => (
              <details key={f.q} name="readcode-faq">
                <summary>
                  {f.q}
                  <span className="faq-plus" aria-hidden="true" />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="readcode-footer">
        <div className="footer-panel">
          <div className="footer-grid">
            <div className="footer-brand">
              <Link href="/" className="footer-wordmark">
                <ReadcodeLogo width={34} height={34} />
                {brand.name}
              </Link>
              <p>{brand.tagline}.</p>
              <a href={`mailto:${footer.email}`}>{footer.email}</a>
            </div>
            <nav className="footer-nav" aria-label="Footer">
              {footer.columns.map(({ title, links }) => (
                <div key={title}>
                  <h2>{title}</h2>
                  <ul>
                    {links.map(({ href, label }) => (
                      <li key={label}>
                        <a href={href}>{label}</a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
          <p className="footer-note">
            The bots, conversations, and activity shown on this page are
            examples from the Readcode prototype.
          </p>
          <div className="footer-oversized" aria-hidden="true">
            {brand.name}
          </div>
        </div>
      </footer>
    </div>
  );
}
