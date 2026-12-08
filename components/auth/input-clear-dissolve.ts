function cubicBezier(value: string) {
  const match = value.match(/cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/);
  if (!match) return (time: number) => time;
  const [x1, y1, x2, y2] = match.slice(1).map(Number);
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  return (time: number) => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    let position = time;
    for (let step = 0; step < 8; step += 1) {
      const difference = ((ax * position + bx) * position + cx) * position - time;
      const derivative = (3 * ax * position + 2 * bx) * position + cx;
      if (Math.abs(difference) < 1e-6 || derivative === 0) break;
      position -= difference / derivative;
    }
    return ((ay * position + by) * position + cy) * position;
  };
}

export function clearWithDissolve(wrap: HTMLDivElement, input: HTMLInputElement, displayText: string) {
  const mirror = wrap.querySelector<HTMLElement>(".t-clear-mirror");
  const placeholder = wrap.querySelector<HTMLElement>(".t-clear-placeholder");
  const glow = wrap.querySelector<HTMLElement>(".t-clear-glow");
  if (!mirror || !placeholder || !glow || !input.value) return () => {};

  input.value = "";
  wrap.classList.remove("has-value");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};

  const styles = getComputedStyle(wrap);
  const numberToken = (name: string, fallback: number) => {
    const parsed = parseFloat(styles.getPropertyValue(name));
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const total = numberToken("--clear-dur", 1000);
  const outDuration = numberToken("--clear-out-dur", 400);
  const inDuration = numberToken("--clear-in-dur", 400);
  const outFly = numberToken("--clear-out-fly", 12);
  const inFly = numberToken("--clear-in-fly", 12);
  const blur = numberToken("--clear-blur", 2);
  const glowDelay = numberToken("--glow-delay", 50);
  const peakAt = numberToken("--glow-peak-at", 0.15);
  const isDark = document.documentElement.classList.contains("dark") || document.documentElement.dataset.theme === "dark";
  const glowOpacity = numberToken("--glow-opacity", 0.42) * (isDark ? 2 : 1);
  const easeOut = cubicBezier(styles.getPropertyValue("--clear-out-ease"));
  const easeIn = cubicBezier(styles.getPropertyValue("--clear-in-ease"));
  const inputStyle = getComputedStyle(input);

  mirror.textContent = displayText.replace(/ /g, "\u00a0");
  mirror.style.opacity = "1";
  mirror.style.font = inputStyle.font;
  mirror.style.color = inputStyle.color;
  placeholder.textContent = input.placeholder;
  placeholder.style.font = inputStyle.font;
  wrap.classList.add("is-clearing");
  glow.style.mixBlendMode = isDark ? "screen" : "multiply";

  const canvas = document.createElement("canvas").getContext("2d");
  if (canvas) canvas.font = inputStyle.font;
  const padLeft = parseFloat(inputStyle.paddingLeft) || 12;
  const width = wrap.clientWidth || 280;
  const spread = numberToken("--glow-spread", 1.5);
  const rgb = isDark ? "255,255,255" : "0,0,0";
  const layers: string[] = [];
  let offset = 0;
  for (const segment of displayText.split(/(\s+)/)) {
    const segmentWidth = canvas?.measureText(segment).width ?? segment.length * 8;
    if (segment.trim()) {
      const center = padLeft + offset + segmentWidth / 2;
      const halfWidth = Math.max(segmentWidth * 0.45, 8) * spread;
      for (const [dx, widthMultiplier, height, alpha] of [
        [0, 0.8, 7, 0.22],
        [halfWidth * 0.45, 0.55, 8, 0.18],
        [-halfWidth * 0.4, 0.65, 6, 0.16],
        [halfWidth * 0.15, 0.9, 5, 0.14],
      ]) {
        layers.push(`radial-gradient(ellipse ${Math.max(halfWidth * widthMultiplier, 2).toFixed(1)}px ${height}px at ${(((center + dx) / width) * 100).toFixed(2)}% 100%, rgba(${rgb},${alpha}), transparent)`);
      }
    }
    offset += segmentWidth;
  }
  glow.style.background = layers.join(", ");
  placeholder.style.transform = `translateY(-${inFly}px)`;
  placeholder.style.opacity = "0.9";
  placeholder.style.filter = `blur(${blur}px)`;

  let frame = 0;
  let active = true;
  const finish = () => {
    if (!active) return;
    active = false;
    cancelAnimationFrame(frame);
    wrap.classList.remove("is-clearing");
    mirror.textContent = "";
    mirror.style.cssText = "";
    placeholder.style.cssText = "";
    glow.style.cssText = "";
  };
  const start = performance.now();
  const tick = (now: number) => {
    if (!active) return;
    const elapsed = now - start;
    const outward = easeOut(Math.min(1, elapsed / outDuration));
    mirror.style.transform = `translateY(${(outward * outFly).toFixed(1)}px)`;
    mirror.style.opacity = (1 - outward).toFixed(3);
    mirror.style.filter = `blur(${(outward * blur).toFixed(1)}px)`;

    const inward = easeIn(Math.min(1, elapsed / inDuration));
    placeholder.style.transform = `translateY(${(-inFly + inward * inFly).toFixed(1)}px)`;
    placeholder.style.opacity = (0.9 + inward * 0.1).toFixed(3);
    placeholder.style.filter = `blur(${(blur - inward * blur).toFixed(1)}px)`;

    const progress = elapsed > glowDelay ? Math.min(1, (elapsed - glowDelay) / Math.max(1, total - glowDelay)) : 0;
    const glowStrength = progress < peakAt ? progress / peakAt : 1 - (progress - peakAt) / (1 - peakAt);
    glow.style.opacity = (glowStrength * glowOpacity).toFixed(3);
    if (elapsed < total) frame = requestAnimationFrame(tick);
    else finish();
  };
  frame = requestAnimationFrame(tick);
  return finish;
}
