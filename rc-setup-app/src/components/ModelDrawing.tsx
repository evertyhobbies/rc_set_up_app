import type { CSSProperties } from "react";

/**
 * A model's uploaded top-down drawing. "line" drawings are an alpha mask painted in the theme's ink colour,
 * so they sit cleanly on the dark background; "original" keeps the picture's own colours.
 */
export function ModelDrawing({ url, style, className = "" }: { url: string; style: "line" | "original"; className?: string }) {
  if (style === "original")
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className={`h-full w-full object-contain ${className}`} draggable={false} />;
  const mask: CSSProperties = {
    WebkitMaskImage: `url("${url}")`,
    maskImage: `url("${url}")`,
    WebkitMaskSize: "contain",
    maskSize: "contain",
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskPosition: "center",
    maskPosition: "center",
  };
  return <div aria-hidden="true" className={`h-full w-full bg-ink-secondary ${className}`} style={mask} />;
}
