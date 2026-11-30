import { ReadcodeLogo } from "./ReadcodeLogo";

export interface BrandMarkProps {
  href?: string;
  className?: string;
  label?: string;
}

export function BrandMark({
  href = "#top",
  className = "brand",
  label = "Readcode home",
}: BrandMarkProps) {
  return (
    <a className={className} href={href} aria-label={label}>
      <ReadcodeLogo width={28} height={28} />
      <span>readcode</span>
    </a>
  );
}

export default BrandMark;
