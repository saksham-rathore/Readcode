"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const motionQuery = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (notify: () => void) => {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const reducedMotion = () => window.matchMedia(motionQuery).matches;

export function ReasoningStream({ content }: { content: string }) {
  const [playing, setPlaying] = useState(true);
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, () => false);
  const viewport = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const preview = content.trim().slice(0, 1800);
  const paragraphs = preview ? preview.split(/\n\s*\n/).filter(Boolean) : ["Waiting for model output."];

  useEffect(() => {
    const track = scroll.current;
    const copy = text.current;
    const frame = viewport.current;
    if (!track || !copy || !frame || reduced || !playing) return;
    const styles = getComputedStyle(frame);
    const number = (name: string, fallback: number) => {
      const parsed = parseFloat(styles.getPropertyValue(name));
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    let timer = 0;
    const step = () => {
      timer = window.setTimeout(() => {
        if (copy.offsetHeight <= frame.clientHeight) {
          step();
          return;
        }
        const lineHeight = parseFloat(getComputedStyle(copy).lineHeight) || 18.2;
        const duration = number("--reason-step", 500);
        const easing = styles.getPropertyValue("--reason-ease").trim() || "ease-out";
        offset.current += lineHeight * number("--reason-lines", 2);
        track.style.transition = `transform ${duration}ms ${easing}`;
        track.style.transform = `translateY(${-offset.current}px)`;
        timer = window.setTimeout(() => {
          const copyHeight = copy.offsetHeight;
          if (offset.current >= copyHeight) {
            offset.current -= copyHeight;
            track.style.transition = "none";
            track.style.transform = `translateY(${-offset.current}px)`;
            void track.offsetWidth;
          }
          step();
        }, duration + 30);
      }, number("--reason-hold", 840));
    };
    step();
    return () => {
      window.clearTimeout(timer);
      const transform = getComputedStyle(track).transform;
      if (transform !== "none") offset.current = -new DOMMatrixReadOnly(transform).m42;
      track.style.transition = "none";
      track.style.transform = `translateY(${-offset.current}px)`;
    };
  }, [playing, reduced]);

  return (
    <div className="workspace-reason" data-proto-card>
      <div className="workspace-reason-head">
        <span>Response stream</span>
        <button type="button" disabled={reduced} aria-label={reduced ? "Motion disabled by system settings" : playing ? "Pause response stream" : "Play response stream"} onClick={() => setPlaying(current => !current)}>
          {reduced ? "Motion off" : playing ? "Pause" : "Play"}
        </button>
      </div>
      <div className="t-reason-viewport" ref={viewport}>
        <div className="t-reason-scroll" data-proto-reason ref={scroll} aria-hidden="true">
          <div className="t-reason-text" ref={text}>{paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
          <div className="t-reason-text" aria-hidden="true">{paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
        </div>
      </div>
    </div>
  );
}
