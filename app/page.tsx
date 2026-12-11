"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { Monitor, Moon, Notebook, Sun } from "@phosphor-icons/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./landing.css";
import "./workspace-demo.css";
import "./landing-theme.css";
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

const landingThemeEvent = "readcode-landing-theme-change";
let fallbackLandingTheme: "light" | "dark" = "light";

function subscribeLandingTheme(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(landingThemeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(landingThemeEvent, onChange);
  };
}

function getLandingTheme(): "light" | "dark" {
  try {
    return window.localStorage.getItem("readcode-landing-theme") === "dark" ? "dark" : "light";
  } catch {
    return fallbackLandingTheme;
  }
}

const modelProviders = [
  { name: "OpenAI", logo: "openai" },
  { name: "Claude", logo: "claude-color" },
  { name: "Gemini", logo: "gemini-color" },
  { name: "Grok", logo: "grok" },
  { name: "DeepSeek", logo: "deepseek-color" },
  { name: "Qwen", logo: "qwen-color" },
];

function ModelRow() {
  return (
    <div className="wrap model-row rv" id="models">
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
const workspaceRosterBots = [
  { type: "hexagon", seed: 0.8 },
  { type: "mech", seed: 0.4 },
  { type: "star", seed: 0.2 },
] satisfies { type: AgentShape; seed: number }[];
function BotJobsShowcase() {
  return (
    <section className="bot-jobs wrap" aria-labelledby="bot-jobs-title">
      <p className="bot-jobs-intro rv">
        Bring your project into Readcode.{" "}
        <span className="bot-intro-roster" aria-hidden="true">
          {workspaceRosterBots.map((bot) => (
            <AgentAvatar key={bot.type} type={bot.type} size={36} seed={bot.seed} />
          ))}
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
        <div className="bot-jobs-stage">
          <div className="bot-jobs-perch" aria-hidden="true">
            {workspaceRosterBots.map((bot) => (
              <AgentAvatar key={bot.type} type={bot.type} size={38} seed={bot.seed} />
            ))}
          </div>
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
    <section className="many-bots wrap" id="features" aria-labelledby="many-bots-title">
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

export default function Landing() {
  const ref = useReveal();
  const [platformMenuOpen, setPlatformMenuOpen] = useState(false);
  const theme = useSyncExternalStore(subscribeLandingTheme, getLandingTheme, () => "light");
  const [themeInteracted, setThemeInteracted] = useState(false);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setThemeInteracted(true);
    fallbackLandingTheme = next;
    try {
      window.localStorage.setItem("readcode-landing-theme", next);
    } catch {
      // The in-memory theme still works when browser storage is unavailable.
    }
    window.dispatchEvent(new Event(landingThemeEvent));
  }

  return (
    <div className="lp" data-theme={theme} ref={ref}>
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
          <button
            className={`theme-toggle t-toggle${themeInteracted ? " is-init" : ""}`}
            type="button"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            data-on={theme === "dark"}
            onClick={toggleTheme}
          >
            <span className="t-toggle-thumb" aria-hidden="true">
              {theme === "dark" ? <Moon size={14} weight="fill" /> : <Sun size={14} weight="fill" />}
            </span>
          </button>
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
