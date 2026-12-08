"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  PictureInPictureIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { AgentAvatar, type AgentShape } from "@/components/ui/AgentAvatar";
import { ReadcodeLogo } from "@/components/ui";
import { useReadcodeDesktop } from "@/lib/readcode-desktop";
import { clearWithDissolve } from "./input-clear-dissolve";
import "./account-screen.css";

type Account = { email: string };
type CredentialField = "email" | "password";

const socialProviders = [
  { id: "google", name: "Google", logo: "/auth/google.png" },
  { id: "github", name: "GitHub", logo: "/auth/github.svg" },
];

const oauthErrors = new Map([
  ["unavailable", "This sign-in provider isn’t configured yet. You can continue with email."],
  ["expired", "Your sign-in request expired. Try starting again."],
  ["cancelled", "Sign-in was cancelled. You can try again or use email."],
  ["account_exists", "Use the sign-in method you originally used for this email."],
  ["email_required", "Verify your primary email with the provider and try again."],
  ["limited", "Too many attempts. Try again in a few minutes."],
  ["failed", "Could not finish social sign-in. Try again or use email."],
]);

const workspaceFeatures = [
  { shape: "mech", title: "Find your starting point", description: "Get oriented in an unfamiliar project." },
  { shape: "flower", title: "Keep answers with your code", description: "Return to conversations from the project they belong to." },
  { shape: "star", title: "Plan the next change", description: "Think through the work before you start building." },
] satisfies { shape: AgentShape; title: string; description: string }[];

export default function AccountScreen({ mode, oauthError }: { mode: "sign-in" | "sign-up"; oauthError?: string }) {
  const signingUp = mode === "sign-up";
  const desktop = useReadcodeDesktop();
  const [account, setAccount] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [pending, setPending] = useState(false);
  const [openingNotch, setOpeningNotch] = useState(false);
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState(() => oauthErrors.get(oauthError ?? "") ?? "");
  const [errorField, setErrorField] = useState<CredentialField | "both" | null>(null);
  const [fieldMessage, setFieldMessage] = useState("");
  const fieldRefs = useRef<Record<CredentialField, HTMLDivElement | null>>({ email: null, password: null });
  const revertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearAnimations = useRef<Partial<Record<CredentialField, () => void>>>({});

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("oauth")) {
      url.searchParams.delete("oauth");
      window.history.replaceState(window.history.state, "", url);
    }
    const controller = new AbortController();
    fetch("/api/account", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { account } = await response.json();
        if (!controller.signal.aborted) setAccount(account);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("Could not check your session. You can sign in again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => {
      controller.abort();
      if (revertTimer.current) clearTimeout(revertTimer.current);
      for (const cancel of Object.values(clearAnimations.current)) cancel?.();
    };
  }, []);

  function syncFieldValue(field: CredentialField) {
    const wrap = fieldRefs.current[field];
    wrap?.classList.toggle("has-value", Boolean(wrap.querySelector("input")?.value));
  }

  function handleFieldInput(field: CredentialField) {
    clearAnimations.current[field]?.();
    clearAnimations.current[field] = undefined;
    syncFieldValue(field);
    clearInputError();
  }

  function clearField(field: CredentialField) {
    const wrap = fieldRefs.current[field];
    const input = wrap?.querySelector<HTMLInputElement>("input");
    if (!wrap || !input?.value) return;
    clearAnimations.current[field]?.();
    const displayText = field === "password" ? "•".repeat(Math.min(input.value.length, 24)) : input.value;
    clearInputError();
    clearAnimations.current[field] = clearWithDissolve(wrap, input, displayText);
    input.focus({ preventScroll: true });
  }

  function clearInputError() {
    if (revertTimer.current) clearTimeout(revertTimer.current);
    revertTimer.current = null;
    setErrorField(null);
    setFieldMessage("");
    for (const input of Object.values(fieldRefs.current)) input?.classList.remove("is-shaking");
  }

  function showInputError(field: CredentialField | "both", detail: string) {
    if (revertTimer.current) clearTimeout(revertTimer.current);
    setErrorField(field);
    setFieldMessage(detail);
    const targets = field === "both" ? [fieldRefs.current.email, fieldRefs.current.password] : [fieldRefs.current[field]];
    for (const input of targets) {
      if (!input) continue;
      input.classList.remove("is-shaking");
      void input.offsetWidth;
      input.classList.add("is-shaking");
    }
    const style = getComputedStyle(targets[0] ?? document.documentElement);
    const ms = (token: string, fallback: number) => parseFloat(style.getPropertyValue(token)) || fallback;
    const shakeMs = ms("--shake-dur-a", 80) * 2 + ms("--shake-dur-b", 60) * 2;
    revertTimer.current = setTimeout(() => {
      setErrorField(null);
      setFieldMessage("");
      revertTimer.current = null;
    }, shakeMs + ms("--revert-hold", 3000));
  }

  async function changeSession(method: "POST" | "DELETE", form?: FormData) {
    setPending(true);
    setMessage("");
    clearInputError();
    try {
      const response = await fetch("/api/account", {
        method,
        ...(form && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, email: form.get("email"), password: form.get("password") }),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (form && (response.status === 401 || response.status === 422)) {
          showInputError("both", result.message ?? "Check your email and password.");
        } else {
          setMessage(result.message ?? "Something went wrong. Try again in a moment.");
        }
        return;
      }
      setAccount(result.account);
      setVisible(false);
    } catch {
      setMessage("Could not connect to Readcode. Try again in a moment.");
    } finally {
      setPending(false);
    }
  }

  async function openNotch() {
    if (!desktop) return;
    setOpeningNotch(true);
    setMessage("");
    try {
      if (!await desktop.openNotch()) setMessage("Universal Notch is still starting. Try again in a moment.");
    } catch {
      setMessage("Could not open Universal Notch. Try again.");
    } finally {
      setOpeningNotch(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!checking && !pending) void changeSession("POST", new FormData(event.currentTarget));
  }

  return (
    <main className="account-page">
      <aside className="account-landscape" aria-labelledby="account-workspace-title">
        <div className="account-workspace">
          <h2 id="account-workspace-title">your AI coding workspace.</h2>
          <ul>
            {workspaceFeatures.map(({ shape, title, description }) => (
              <li key={shape}>
                <span aria-hidden="true"><AgentAvatar type={shape} size={34} /></span>
                <div><strong>{title}</strong><p>{description}</p></div>
              </li>
            ))}
          </ul>
        </div>
        <div className="account-mascot" aria-hidden="true">
          <ReadcodeLogo width={126} height={126} />
        </div>
      </aside>

      <div className="account-main">
        <header className="account-header">
          <Link href="/" className="account-brand"><ReadcodeLogo /> readcode</Link>
          <Link href="/" className="account-back">
            <ArrowLeftIcon size={16} aria-hidden="true" /> Back to Readcode
          </Link>
        </header>

        <section className="account-content" aria-labelledby="account-title">
          {account ? (
            <>
              <span className="account-heading-icon"><CheckCircleIcon size={24} weight="duotone" aria-hidden="true" /></span>
              <h1 id="account-title">you’re signed in.</h1>
              <p className="account-intro">Signed in as <strong className="account-email">{account.email}</strong>.</p>
              <Link
                href="/workspace"
                prefetch={false}
                className="account-primary"
                onNavigate={(event) => {
                  event.preventDefault();
                  window.location.assign("/workspace");
                }}
              >
                Open workspace <ArrowRightIcon size={17} aria-hidden="true" />
              </Link>
              {desktop && (
                <button type="button" className="account-primary account-secondary" disabled={pending || openingNotch} onClick={() => void openNotch()}>
                  {openingNotch ? "Opening Notch…" : "Open Notch"} <PictureInPictureIcon size={17} aria-hidden="true" />
                </button>
              )}
              <button type="button" className="account-sign-out" disabled={pending || openingNotch} onClick={() => void changeSession("DELETE")}>
                {pending ? "Signing out…" : "Sign out"}
              </button>
            </>
          ) : (
            <>
              <h1 id="account-title">{signingUp ? "create your account." : "welcome back."}</h1>
              <p className="account-intro">{signingUp ? "Make a home for your projects and coding conversations." : "Sign in to your Readcode account."}</p>
              <nav className="account-providers" aria-label="Social sign-in">
                {socialProviders.map(({ id, name, logo }) => (
                  <a key={id} href={`/api/account/oauth/${id}?mode=${mode}`}>
                    <Image src={logo} alt="" width={18} height={18} />
                    Continue with {name}
                  </a>
                ))}
              </nav>
              <div className="account-divider">or</div>
              <form className="account-form" method="post" action="/api/account" onSubmit={submit}>
                <label htmlFor="account-email">Email</label>
                <div className={`t-input-wrap${errorField === "email" || errorField === "both" ? " is-error" : ""}`}>
                  <div className={`account-input t-input t-clear${errorField === "email" || errorField === "both" ? " is-error" : ""}`} ref={(node) => { fieldRefs.current.email = node; }} onAnimationEnd={(event) => event.currentTarget.classList.remove("is-shaking")}>
                    <EnvelopeSimpleIcon className="account-input-icon" size={19} aria-hidden="true" />
                    <input type="email" id="account-email" name="email" autoComplete="username" placeholder="you@example.com" maxLength={254} required aria-invalid={errorField === "email" || errorField === "both"} aria-describedby={errorField === "email" ? "account-email-error" : errorField === "both" ? "account-password-error" : undefined} onInput={() => handleFieldInput("email")} onFocus={() => syncFieldValue("email")} onInvalid={(event) => { event.preventDefault(); showInputError("email", event.currentTarget.validity.valueMissing ? "Enter your email address." : "Enter a valid email address."); }} />
                    <span className="t-clear-mirror" aria-hidden="true" />
                    <span className="t-clear-placeholder" aria-hidden="true" />
                    <span className="t-clear-glow" aria-hidden="true" />
                    <button type="button" className="t-clear-btn" aria-label="Clear email" onPointerDown={(event) => { if (document.activeElement === fieldRefs.current.email?.querySelector("input")) event.preventDefault(); }} onClick={() => clearField("email")}><XIcon size={15} aria-hidden="true" /></button>
                  </div>
                  <p className="t-error-msg" id="account-email-error" aria-live="polite">{errorField === "email" ? fieldMessage : ""}</p>
                </div>
                <label htmlFor="account-password">Password</label>
                <div className={`t-input-wrap${errorField === "password" || errorField === "both" ? " is-error" : ""}`}>
                  <div className={`account-input t-input t-clear account-password-field${errorField === "password" || errorField === "both" ? " is-error" : ""}`} ref={(node) => { fieldRefs.current.password = node; }} onAnimationEnd={(event) => event.currentTarget.classList.remove("is-shaking")}>
                    <input
                      id="account-password"
                      name="password"
                      type={visible ? "text" : "password"}
                      autoComplete={signingUp ? "new-password" : "current-password"}
                      placeholder="Password"
                      aria-invalid={errorField === "password" || errorField === "both"}
                      aria-describedby={[signingUp ? "account-password-hint" : "", errorField === "password" || errorField === "both" ? "account-password-error" : ""].filter(Boolean).join(" ") || undefined}
                      pattern={signingUp ? "[\\s\\S]{8,20}" : undefined}
                      maxLength={signingUp ? undefined : 128}
                      required
                      onInput={() => handleFieldInput("password")}
                      onFocus={() => syncFieldValue("password")}
                      onInvalid={(event) => { event.preventDefault(); if (!(event.currentTarget.form?.elements.namedItem("email") as HTMLInputElement)?.validity.valid) return; showInputError("password", event.currentTarget.validity.valueMissing ? "Enter your password." : "Use 8 to 20 characters for your password."); }}
                    />
                    <span className="t-clear-mirror" aria-hidden="true" />
                    <span className="t-clear-placeholder" aria-hidden="true" />
                    <span className="t-clear-glow" aria-hidden="true" />
                    <button type="button" className="t-clear-btn" aria-label="Clear password" onPointerDown={(event) => { if (document.activeElement === fieldRefs.current.password?.querySelector("input")) event.preventDefault(); }} onClick={() => clearField("password")}><XIcon size={15} aria-hidden="true" /></button>
                    <button type="button" className="account-password-toggle" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
                      {visible ? <EyeSlashIcon size={20} aria-hidden="true" /> : <EyeIcon size={20} aria-hidden="true" />}
                    </button>
                  </div>
                  <p className="t-error-msg" id="account-password-error" aria-live="polite">{errorField === "password" || errorField === "both" ? fieldMessage : ""}</p>
                </div>
                {signingUp && <p className="account-hint" id="account-password-hint">Use 8 to 20 characters.</p>}
                <button type="submit" className="account-primary" disabled={checking || pending}>
                  {pending ? (signingUp ? "Creating account…" : "Signing in…") : (signingUp ? "Create account" : "Sign in")}
                  <ArrowRightIcon size={17} aria-hidden="true" />
                </button>
              </form>
            </>
          )}

          {message && (
            <p className="account-notice" role="alert">
              <WarningCircleIcon size={18} aria-hidden="true" /> {message}
            </p>
          )}
          {!account && (
            <div className="account-links">
              <p>{signingUp ? "Already have an account?" : "New to Readcode?"}{" "}
                <Link href={signingUp ? "/sign-in" : "/sign-up"}>{signingUp ? "Sign in" : "Sign up"}</Link>
              </p>
              <Link href="/#faq">Help</Link>
            </div>
          )}
        </section>

        <footer className="account-footer"><Link href="/#demo">Explore Readcode without an account</Link></footer>
      </div>
    </main>
  );
}
