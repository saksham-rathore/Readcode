"use client";

type LegacyAgentShape =
  | "clover"
  | "ghost"
  | "flower"
  | "mech"
  | "square"
  | "orange"
  | "hexagon"
  | "star";

export type AgentShape = LegacyAgentShape
  | "svg_29" | "svg_20" | "svg_25" | "svg_21" | "svg_13" | "svg_16"
  | "svg_17" | "svg_23" | "svg_5" | "svg_10" | "svg_22" | "svg_8"
  | "svg_11" | "svg_9" | "svg_12" | "svg_24" | "svg_15";

type Props = {
  type: AgentShape;
  size?: number | string;
  seed?: number;
  className?: string;
  state?: "default" | "working" | "sleeping";
};

// Saved avatar IDs stay valid for existing accounts and threads.
const variants: Record<LegacyAgentShape, readonly number[]> = {
  clover: [29, 17, 11],
  ghost: [20, 25],
  flower: [25, 22, 13],
  mech: [23, 9, 21],
  square: [21, 15],
  orange: [5, 12, 23],
  hexagon: [15, 16, 8],
  star: [24, 10],
};

const eyes = {
  heart: { color: "#f12b93", left: [6, 6, 1, 3], right: [9, 6, 1, 3] },
  orangeFlame: { color: "#fb7c01", left: [6, 7, 1, 3], right: [9, 7, 1, 3] },
  goldFlame: { color: "#e5a915", left: [5, 10, 2, 3], right: [9, 10, 2, 3] },
  cat: { color: "#894ef0", left: [4, 9, 2, 3], right: [10, 9, 2, 3] },
  cloud: { color: "#894ef0", left: [5, 7, 2, 3], right: [10, 7, 2, 3] },
  oval: { color: "#894ef0", left: [3, 10, 2, 3], right: [11, 10, 2, 3] },
  orangeMech: { color: "#fb7c01", left: [4, 8, 2, 3], right: [10, 8, 2, 3] },
  greenMech: { color: "#26cb96", left: [4, 9, 2, 3], right: [10, 9, 2, 3] },
  blue: { color: "#286ef9", left: [4, 7, 2, 4], right: [10, 7, 2, 4] },
  star: { color: "#10a760", left: [8, 9, 1, 3], right: [11, 9, 1, 3] },
} as const;
const eyeVariant: Record<number, keyof typeof eyes> = {
  29: "heart", 17: "heart", 11: "heart",
  20: "orangeFlame", 22: "goldFlame", 13: "goldFlame",
  5: "cat", 12: "cat", 25: "cloud", 15: "oval",
  23: "orangeMech", 9: "orangeMech", 21: "greenMech",
  16: "blue", 8: "blue", 24: "star", 10: "star",
};

export function AgentAvatar({
  type,
  size = 36,
  seed = 0.3,
  className,
  state = "default",
}: Props) {
  const displaySize = typeof size === "number" ? Math.round(size * 1.1) : size;
  const choices = type.startsWith("svg_") ? null : variants[type as LegacyAgentShape];
  const variant = choices ? choices[Math.floor(Math.abs(seed % 1) * choices.length)] : Number(type.slice(4));
  const eye = eyes[eyeVariant[variant]];
  const hopDuration = 3.5 + (variant % 5) * 0.6 + Math.abs(seed % 1);
  const blinkDuration = 4.2 + (variant % 7) * 0.55 + Math.abs(seed % 1);

  return (
    <span
      className={["bot-avatar", `bot-avatar--${state}`, className].filter(Boolean).join(" ")}
      style={{
        width: displaySize,
        height: displaySize,
        "--bot-center-x": variant === 24 || variant === 10 ? "0%" : "10%",
        "--bot-hop-duration": `${hopDuration}s`,
        "--bot-blink-duration": `${blinkDuration}s`,
        "--bot-blink-delay": `${-((variant * 0.43 + Math.abs(seed) * 3) % blinkDuration)}s`,
        animationDelay: `${-((variant * 0.31 + Math.abs(seed) * 4) % hopDuration)}s`,
      } as React.CSSProperties}
    >
      <img className="bot-avatar-art" src={`/bots/svg_${variant}.svg`} alt="" draggable={false} />
      <svg className="bot-avatar-blink" viewBox="0 0 20 20" aria-hidden="true">
        {[eye.left, eye.right].map(([x, y, width, height], index) => (
          <g key={index} className="bot-avatar-eyelid">
            <rect x={x} y={y} width={width} height={height} rx={width / 2} fill={eye.color} />
            <path d={`M${x} ${y + height / 2}h${width}`} stroke="#fff" strokeWidth="0.6" strokeLinecap="round" />
          </g>
        ))}
      </svg>
    </span>
  );
}
