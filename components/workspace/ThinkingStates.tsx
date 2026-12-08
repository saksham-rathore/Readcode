"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const waitingStates = ["Thinking", "Working on your request", "Preparing a reply"];
const motionQuery = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (notify: () => void) => {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const reducedMotion = () => window.matchMedia(motionQuery).matches;

export function ThinkingStates({ writing }: { writing: boolean }) {
  const [current, setCurrent] = useState(waitingStates[0]);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);
  const [exiting, setExiting] = useState(false);
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, () => false);
  const element = useRef<HTMLSpanElement>(null);
  const firstCycle = useRef(true);
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (releaseTimer.current) clearTimeout(releaseTimer.current);
    if (exitTimer.current) clearTimeout(exitTimer.current);
    if (settleTimer.current) clearTimeout(settleTimer.current);
  }, []);

  useEffect(() => {
    if (reduced || (writing && current === "Writing response")) return;
    const styles = getComputedStyle(element.current ?? document.documentElement);
    const number = (name: string, fallback: number) => {
      const parsed = parseFloat(styles.getPropertyValue(name));
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    const swap = number("--think-swap", 150);
    const gap = number("--think-gap", 50);
    const hold = number("--think-hold", 2000);
    const next = writing ? "Writing response" : current === "Writing response" ? waitingStates[0] : waitingStates[(waitingStates.indexOf(current) + 1) % waitingStates.length];
    const delay = writing || current === "Writing response" ? 0 : hold + (firstCycle.current ? 0 : swap + gap);
    const timer = setTimeout(() => {
      firstCycle.current = false;
      setLeaving(current);
      setCurrent(next);
      setEntering(true);
      setExiting(false);
      if (releaseTimer.current) clearTimeout(releaseTimer.current);
      if (exitTimer.current) clearTimeout(exitTimer.current);
      if (settleTimer.current) clearTimeout(settleTimer.current);
      exitTimer.current = setTimeout(() => setExiting(true), 0);
      releaseTimer.current = setTimeout(() => setEntering(false), gap);
      settleTimer.current = setTimeout(() => setLeaving(null), swap + gap);
    }, delay);
    return () => clearTimeout(timer);
  }, [current, reduced, writing]);

  const label = reduced ? (writing ? "Writing response" : waitingStates[0]) : current;
  return (
    <span className="t-think" role="status" aria-live="polite" ref={element}>
      <span className="t-think-sizer" aria-hidden="true">Working on your request</span>
      {!reduced && leaving !== null && <span className={`t-think-text${exiting ? " is-exit" : ""}`} data-text={leaving} aria-hidden="true">{leaving}</span>}
      <span className={`t-think-text${!reduced && entering ? " is-enter-start" : ""}`} data-text={label}>{label}</span>
    </span>
  );
}
