import Image from "next/image";
import pookieLogo from "../../public/landing/pookie-logo-clean.png";

export interface ReadcodeLogoProps {
  width?: number;
  height?: number;
}

export function ReadcodeLogo({ width = 42, height = 42 }: ReadcodeLogoProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: "relative",
        display: "inline-block",
        width,
        height,
        flexShrink: 0,
        overflow: "hidden",
        borderRadius: Math.max(4, Math.round(Math.min(width, height) * 0.18)),
        background: "#04A2ED",
        boxSizing: "border-box",
      }}
    >
      <Image
        src={pookieLogo}
        alt=""
        width={96}
        height={96}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          objectFit: "contain",
          imageRendering: "pixelated",
        }}
        unoptimized
      />
    </span>
  );
}
