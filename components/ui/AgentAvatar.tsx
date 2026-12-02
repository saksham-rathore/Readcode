"use client";

import { BotAvatar, botAvatarPresets, type BotAvatarProps } from "bot-avatars";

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
  size?: BotAvatarProps["size"];
  seed?: number;
  className?: string;
  color?: string;
  state?: BotAvatarProps["state"];
  face?: BotAvatarProps["face"];
  jumpEvery?: number;
  eyeVariant?: number;
};

type PixelRow = [y: number, x: number, width: number];
const tops: Record<AgentShape, PixelRow[]> = {
  orange: [[0, 3, 2], [0, 11, 2], [1, 2, 4], [1, 10, 4], [2, 2, 5], [2, 9, 5], [3, 3, 5], [3, 8, 5], [4, 3, 10], [5, 2, 12], [6, 2, 12], [7, 3, 10]],
  flower: [[0, 3, 3], [0, 10, 3], [1, 2, 5], [1, 9, 5], [2, 2, 6], [2, 8, 6], [3, 2, 6], [3, 8, 6], [4, 2, 12], [5, 2, 12], [6, 3, 10], [7, 3, 10]],
  mech: [[0, 2, 2], [0, 12, 2], [1, 2, 4], [1, 10, 4], [2, 1, 6], [2, 9, 6], [3, 2, 6], [3, 8, 6], [4, 3, 10], [5, 2, 12], [6, 2, 12], [7, 3, 10]],
  ghost: [[0, 2, 2], [0, 12, 2], [1, 2, 3], [1, 11, 3], [2, 2, 4], [2, 10, 4], [3, 3, 5], [3, 8, 5], [4, 3, 10], [5, 2, 12], [6, 2, 12], [7, 3, 10]],
  hexagon: [[2, 4, 2], [2, 10, 2], [3, 3, 4], [3, 9, 4], [4, 2, 12], [5, 2, 12], [6, 2, 12], [7, 3, 10]],
  clover: [[0, 4, 2], [0, 10, 2], [1, 4, 2], [1, 10, 2], [2, 3, 4], [2, 9, 4], [3, 3, 4], [3, 9, 4], [4, 3, 10], [5, 2, 12], [6, 2, 12], [7, 3, 10]],
  square: [[0, 4, 3], [1, 3, 5], [2, 3, 5], [2, 11, 2], [3, 3, 7], [3, 10, 3], [4, 3, 10], [5, 2, 12], [6, 2, 12], [7, 3, 10]],
  star: [[2, 3, 4], [2, 10, 3], [3, 2, 6], [3, 8, 6], [4, 2, 12], [5, 2, 12], [6, 3, 10], [7, 3, 10]],
};
const bottoms: Record<AgentShape, PixelRow[]> = {
  clover: [[8, 4, 8], [9, 2, 12], [10, 1, 14], [11, 0, 16], [12, 0, 16], [13, 0, 16], [14, 0, 16], [15, 0, 16], [16, 1, 14], [17, 2, 12], [18, 4, 8]],
  ghost: [[8, 2, 12], [9, 1, 14], [10, 1, 14], [11, 0, 16], [12, 0, 16], [13, 0, 16], [14, 0, 16], [15, 0, 16], [16, 0, 16], [17, 0, 16], [18, 1, 14]],
  flower: [[8, 3, 10], [9, 2, 12], [10, 1, 14], [11, 1, 14], [12, 1, 14], [13, 1, 14], [14, 1, 14], [15, 1, 14], [16, 1, 14], [17, 1, 14], [18, 2, 12]],
  mech: [[8, 3, 10], [9, 1, 14], [10, 1, 14], [11, 1, 14], [12, 1, 14], [13, 1, 14], [14, 1, 14], [15, 1, 14], [16, 1, 14], [17, 2, 12], [18, 3, 10]],
  square: [[8, 4, 8], [9, 3, 10], [10, 2, 12], [11, 2, 12], [12, 2, 12], [13, 2, 12], [14, 2, 12], [15, 2, 12], [16, 2, 12], [17, 2, 12], [18, 3, 10]],
  orange: [[8, 6, 4], [9, 5, 6], [10, 4, 8], [11, 3, 10], [12, 2, 12], [13, 1, 14], [14, 0, 16], [15, 0, 16], [16, 0, 16], [17, 1, 14], [18, 2, 12]],
  hexagon: [[8, 5, 6], [9, 4, 8], [10, 3, 10], [11, 2, 12], [12, 1, 14], [13, 1, 14], [14, 1, 14], [15, 2, 12], [16, 3, 10], [17, 4, 8], [18, 5, 6]],
  star: [[8, 3, 10], [9, 2, 12], [10, 1, 14], [11, 0, 16], [12, 0, 16], [13, 0, 16], [14, 0, 16], [15, 0, 16], [16, 1, 14], [17, 1, 14], [18, 3, 10]],
};
const bodies: Record<AgentShape, string> = Object.fromEntries(
  Object.entries(tops).map(([type, rows]) => [
    type,
    [...rows, ...bottoms[type as AgentShape]]
      .map(([y, x, width]) => `M${10 + x * 5} ${2.5 + y * 5}h${width * 5}v5h-${width * 5}z`)
      .join(""),
  ]),
) as Record<AgentShape, string>;
const libraryTypes: Record<AgentShape, BotAvatarProps["type"]> = {
  clover: "clover",
  ghost: "ghost",
  flower: "flower",
  mech: "mech",
  square: "square",
  orange: "cat",
  hexagon: "hexagon",
  star: "star",
};

// Give each character a distinct eye size while keeping the library's blinking eyes.
const eyeScales = {
  clover: 1.18,
  ghost: 0.84,
  flower: 1.08,
  mech: 0.76,
  square: 1.12,
  cat: 0.92,
  hexagon: 1.2,
  star: 0.72,
} as const;

for (const [type, scale] of Object.entries(eyeScales)) {
  botAvatarPresets[type as keyof typeof eyeScales].faceScale = scale;
}

export function AgentAvatar({
  type,
  size = 36,
  seed = 0.3,
  className,
  color,
  state,
  face,
  jumpEvery,
}: Props) {
  const displaySize = typeof size === "number" ? Math.round(size * 1.1) : size;
  const motionState = state ?? "default";

  return (
    <span
      className={["pookie-avatar", "pixel-bot", `pixel-bot--${motionState}`, className]
        .filter(Boolean)
        .join(" ")}
      style={{ width: displaySize, height: displaySize, animationDelay: `${-seed * 4}s` }}
    >
      <BotAvatar
        className="pixel-bot-canvas"
        type={libraryTypes[type]}
        path={bodies[type]}
        size={displaySize}
        seed={seed}
        color={color}
        ink="#fff"
        state={motionState}
        face={face}
        jumpEvery={jumpEvery ?? 0}
        shading="flat"
        turn={0}
        interactive={false}
        paused={motionState !== "default"}
        style={{ width: "50%", height: "50%", margin: 0, imageRendering: "pixelated" }}
      />
    </span>
  );
}
