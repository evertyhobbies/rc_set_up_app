const TYPES = ["image/png", "image/webp"];
const MAX_BYTES = 3 * 1024 * 1024;
const frac = (n: unknown, d: number) => (typeof n === "number" && n >= 0 && n <= 1 ? n : d);

/** Check a drawing sent from the editor: optional image (data URL), style and axle lines. */
export function readDrawingBody(b: Record<string, unknown>) {
  const frontAxle = frac(b.frontAxle, 0.23);
  const rearAxle = frac(b.rearAxle, 0.8);
  if (frontAxle >= rearAxle) return { error: "The front axle must be above the rear axle" } as const;
  const style = b.style === "original" ? "original" : "line";
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ").slice(0, 80) : undefined;
  if (typeof b.image !== "string") return { value: { frontAxle, rearAxle, style, name } } as const;
  const m = b.image.match(/^data:(image\/(?:png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m || !TYPES.includes(m[1])) return { error: "Send a PNG or WebP image" } as const;
  if (m[2].length * 0.75 > MAX_BYTES) return { error: "Drawing is too large" } as const;
  const width = Math.round(Number(b.width)), height = Math.round(Number(b.height));
  if (!(width > 0 && height > 0 && width <= 4000 && height <= 4000)) return { error: "Bad size" } as const;
  return { value: { frontAxle, rearAxle, style, name, image: m[2], contentType: m[1], width, height } } as const;
}
