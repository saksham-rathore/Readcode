"use client";

import { useLayoutEffect, useRef } from "react";
import type { Element as HastElement, ElementContent, Root } from "hast";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const skipTags = new Set(["code", "pre", "kbd", "samp", "script", "style", "svg"]);

// Keep Markdown structure intact and give only prose words a reveal hook.
function rehypeStreamWords() {
  return (tree: Root) => {
    const walk = (element: HastElement) => {
      if (skipTags.has(element.tagName)) return;
      element.children = element.children.flatMap((child): ElementContent[] => {
        if (child.type === "element") {
          walk(child);
          return [child];
        }
        if (child.type !== "text") return [child];
        return (child.value.match(/\S+|\s+/g) ?? []).map(part =>
          /^\s+$/.test(part)
            ? { type: "text", value: part }
            : { type: "element", tagName: "span", properties: { className: ["t-stream-w"] }, children: [{ type: "text", value: part }] },
        );
      });
    };
    for (const child of tree.children) if (child.type === "element") walk(child);
  };
}

export function StreamingMessageContent({ content }: { content: string }) {
  const container = useRef<HTMLDivElement>(null);
  const seen = useRef(new WeakSet<HTMLElement>());
  const nextRevealAt = useRef(0);

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const value = getComputedStyle(root).getPropertyValue("--stream-gap").trim();
    const gap = value.endsWith("s") && !value.endsWith("ms") ? parseFloat(value) * 1000 : parseFloat(value) || 60;
    const now = performance.now();
    nextRevealAt.current = Math.min(Math.max(nextRevealAt.current, now), now + gap * 6);
    for (const word of root.querySelectorAll<HTMLElement>(".t-stream-w")) {
      if (seen.current.has(word)) continue;
      seen.current.add(word);
      if (reduce) {
        word.classList.add("is-in");
        continue;
      }
      const delay = Math.max(0, nextRevealAt.current - now);
      setTimeout(() => word.classList.add("is-in"), delay);
      nextRevealAt.current += gap;
    }
  }, [content]);

  return <div className="workspace-markdown t-stream" ref={container}><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeStreamWords]}>{content}</ReactMarkdown></div>;
}
