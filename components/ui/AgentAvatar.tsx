"use client";

export type AgentShape =
  | "clover"
  | "ghost"
  | "flower"
  | "mech"
  | "square"
  | "orange"
  | "hexagon"
  | "star";

type Props = {
  type: AgentShape;
  size?: number | string;
  seed?: number;
  className?: string;
  state?: "default" | "working" | "sleeping";
};

// Saved avatar IDs stay valid for existing accounts and threads.
const variants: Record<AgentShape, readonly number[]> = {
  clover: [29, 17, 11],
  ghost: [20, 25],
  flower: [25, 22, 13],
  mech: [23, 9, 21],
  square: [21, 15],
  orange: [5, 12, 23],
  hexagon: [15, 16, 8],
  star: [24, 10],
};

export function AgentAvatar({
  type,
  size = 36,
  seed = 0.3,
  className,
  state = "default",
}: Props) {
  const displaySize = typeof size === "number" ? Math.round(size * 1.1) : size;
  const choices = variants[type];
  const variant = choices[Math.floor(Math.abs(seed % 1) * choices.length)];

  return (
    <span
      className={["bot-avatar", `bot-avatar--${state}`, className].filter(Boolean).join(" ")}
      style={{ width: displaySize, height: displaySize, animationDelay: `${-seed * 4}s` }}
    >
      <img className="bot-avatar-art" src={`/bots/svg_${variant}.svg`} alt="" draggable={false} />
    </span>
  );
}
