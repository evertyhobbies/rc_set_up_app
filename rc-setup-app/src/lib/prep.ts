// Tire prep for a practice run. Shared by server and client.

export type PartPick = { id: string; label: string } | null; // label kept so it still reads if the part is deleted
export type AxlePrep = { tire: PartPick; lanes: boolean[]; glue: boolean[] }; // lanes: inside → outside; glue: 1mm → 5mm from the outside edge
export type Prep = { sauce: PartPick; front: AxlePrep; rear: AxlePrep; soakMin: number | null; warmer: boolean; warmMin: number | null; warmTemp: number | null; notes: string };

export const LANES = 5;
export const GLUE_MM = 5;
const flags = (n: number, v: unknown) => [...Array(n)].map((_, i) => Array.isArray(v) && v[i] === true);
const pick = (v: unknown): PartPick => {
  const o = v as { id?: unknown; label?: unknown } | null;
  return o && typeof o.id === "string" && typeof o.label === "string" ? { id: o.id.slice(0, 40), label: o.label.slice(0, 120) } : null;
};
const num = (v: unknown, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n * 10) / 10) : null;
};
const axle = (v: unknown): AxlePrep => {
  const o = (v ?? {}) as Record<string, unknown>;
  return { tire: pick(o.tire), lanes: flags(LANES, o.lanes), glue: flags(GLUE_MM, o.glue) };
};

export function emptyPrep(): Prep {
  return { sauce: null, front: axle(null), rear: axle(null), soakMin: 10, warmer: false, warmMin: null, warmTemp: null, notes: "" };
}

/** Clean anything stored or sent into a well-formed Prep. */
export function normalizePrep(v: unknown): Prep {
  const o = (v ?? {}) as Record<string, unknown>;
  // One sauce for both ends (older prep stored one per axle: use the front's, else the rear's)
  const old = (k: string) => pick(((o[k] ?? {}) as Record<string, unknown>).sauce);
  return {
    sauce: pick(o.sauce) ?? old("front") ?? old("rear"),
    front: axle(o.front),
    rear: axle(o.rear),
    soakMin: num(o.soakMin, 600),
    warmer: o.warmer === true,
    warmMin: num(o.warmMin, 600),
    warmTemp: num(o.warmTemp, 400),
    notes: typeof o.notes === "string" ? o.notes.slice(0, 500) : "",
  };
}
