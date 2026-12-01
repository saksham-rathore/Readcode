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
  size?: number;
  seed?: number;
  className?: string;
  color?: string;
  eyeVariant?: number;
  jumpEvery?: number;
};

const colors: Record<AgentShape, string> = {
  clover: "#10a760",
  ghost: "#fb7c01",
  flower: "#f12b93",
  mech: "#10a760",
  square: "#10a760",
  orange: "#fb7c01",
  hexagon: "#f12b93",
  star: "#fb7c01",
};

// The ears and lower body use separate pixel rows so each pet has its own shape.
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
    [...rows, ...bottoms[type as AgentShape]].map(([y, x, width]) => `M${x} ${y}h${width}v1H${x}z`).join(""),
  ]),
) as Record<AgentShape, string>;

const eyeShapes = [
  "M4 11h2v1H4zM3 12h3v1H3zM11 11h2v1H11zM10 12h3v1H10z",
  "M3 11h2v1H3zM3 12h3v1H3zM10 11h2v1H10zM10 12h3v1H10z",
  "M4 11h2v1H4zM3 12h3v1H3zM4 13h1v1H4zM11 11h2v1H11zM10 12h3v1H10zM11 13h1v1H11z",
  "M4 11h1v1H4zM3 12h3v1H3zM11 11h1v1H11zM10 12h3v1H10z",
  "M3 11h3v1H3zM3 12h3v1H3zM10 11h3v1H10zM10 12h3v1H10z",
];
const eyeVariants: Record<AgentShape, number> = {
  orange: 0, flower: 1, mech: 2, ghost: 3,
  clover: 4, square: 4, hexagon: 4, star: 4,
};
const jumpIntervals: Record<AgentShape, number> = {
  orange: 10, flower: 5, mech: 15, ghost: 13,
  clover: 23, square: 23, hexagon: 23, star: 23,
};
const blinkIntervals: Record<AgentShape, number> = {
  orange: 4.1, flower: 5.3, mech: 6.7, ghost: 4.7,
  clover: 5.9, square: 6.2, hexagon: 7.6, star: 7.2,
};

export function AgentAvatar({ type, size = 36, seed = 0.3, className, color, eyeVariant, jumpEvery }: Props) {
  const interval = jumpEvery ?? jumpIntervals[type];
  const variant = eyeVariant ?? eyeVariants[type];
  const eyes = eyeShapes[variant % eyeShapes.length];
  const blinkInterval = blinkIntervals[type];
  const blinkStyle = {
    animationDuration: `${blinkInterval}s`,
    animationDelay: `${-(seed + variant * 0.11) * blinkInterval}s`,
  };
  return (
    <svg
      className={["pookie-avatar", className].filter(Boolean).join(" ")}
      width={size}
      height={size}
      viewBox="0 0 16 19"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{ animationDuration: `${interval}s`, animationDelay: `${-seed * interval}s` }}
    >
      <path d={bodies[type]} fill={color ?? colors[type]} />
      <g className="pookie-eyes-open" fill="#fff" style={blinkStyle}>
        <path d={eyes} />
      </g>
      <g className="pookie-eyes-closed" fill="#fff" style={blinkStyle}>
        <path d="M3 12h2v1H3zM10 12h2v1H10z" />
      </g>
    </svg>
  );
}
