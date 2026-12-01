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
  ghost: "#894ef0",
  flower: "#f12b93",
  mech: "#286ef9",
  square: "#10a760",
  orange: "#fb7c01",
  hexagon: "#04a2ed",
  star: "#fb7c01",
};

// Pixel rows follow the bunny silhouettes in the supplied reference sheet.
const body = "M3 0h3v1H3zM2 1h5v1H2zM10 1h3v1H10zM1 2h7v1H1zM9 2h6v1H9zM1 3h7v1H1zM8 3h7v1H8zM1 4h14v1H1zM1 5h14v1H1zM2 6h12v1H2zM3 7h10v1H3zM3 8h10v1H3zM2 9h12v1H2zM1 10h14v1H1zM0 11h16v1H0zM0 12h16v1H0zM0 13h16v1H0zM0 14h16v1H0zM0 15h16v1H0zM1 16h14v1H1zM2 17h12v1H2zM3 18h10v1H3z";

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
      <path d={body} fill={color ?? colors[type]} />
      <g className="pookie-eyes-open" fill="#fff" style={blinkStyle}>
        <path d={eyes} />
      </g>
      <g className="pookie-eyes-closed" fill="#fff" style={blinkStyle}>
        <path d="M3 12h2v1H3zM10 12h2v1H10z" />
      </g>
    </svg>
  );
}
