// Gearing on the Summary: pinion, spur and the chassis's internal ratio give the final drive ratio.
// Shared by server and client.

/** Which template fields hold each gear value, plus the chassis's usual internal ratio (e.g. 1.9 on an X4). */
export type GearingConfig = {
  pinion: string;
  spur: string;
  internal: string;
  internalDefault: number | null;
};

export function parseGearing(v: unknown): GearingConfig | null {
  const o = v as Partial<GearingConfig> | null;
  if (
    !o ||
    typeof o.pinion !== "string" ||
    typeof o.spur !== "string" ||
    typeof o.internal !== "string"
  )
    return null;
  const d = Number(o.internalDefault);
  return {
    pinion: o.pinion,
    spur: o.spur,
    internal: o.internal,
    internalDefault: Number.isFinite(d) && d > 0 ? d : null,
  };
}

const num = (s: string | null | undefined) => {
  const n = parseFloat(String(s ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** FDR = (spur ÷ pinion) × internal ratio, to 2 decimals; null until all three are known. */
export function finalDrive(
  spur: string | undefined,
  pinion: string | undefined,
  internal: string | undefined,
  internalDefault: number | null,
) {
  const s = num(spur),
    p = num(pinion),
    i = num(internal) ?? internalDefault;
  if (!s || !p || !i) return null;
  return Math.round((s / p) * i * 100) / 100;
}

/** Box-name guesses for PDF sheets. */
export const PINION_BOX = /pinion/i;
export const SPUR_BOX = /spur/i;
export const INTERNAL_BOX = /internal|int-?ratio|gear-?ratio(?!.*final)/i;
