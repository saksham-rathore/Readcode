import Image from "next/image";

export interface ReadcodeLogoProps {
  width?: number;
  height?: number;
}

export function ReadcodeLogo({ width = 42, height = 42 }: ReadcodeLogoProps) {
  return (
    <Image
      src="/landing/readcode-mark.svg"
      alt=""
      width={width}
      height={height}
      style={{ flexShrink: 0, objectFit: "contain" }}
      unoptimized
    />
  );
}
