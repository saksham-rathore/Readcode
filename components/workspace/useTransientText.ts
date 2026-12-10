"use client";

import { useEffect, useState } from "react";

/** Text notices disappear five seconds after their latest change. */
export function useTransientText(initial = "") {
  const [text, setText] = useState(initial);

  useEffect(() => {
    if (!text) return;
    const timer = window.setTimeout(() => setText(""), 5000);
    return () => window.clearTimeout(timer);
  }, [text]);

  return [text, setText] as const;
}
