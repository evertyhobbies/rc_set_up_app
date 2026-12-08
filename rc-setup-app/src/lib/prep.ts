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

const lanesText = (l: boolean[]) => {
  const on = l.map((v, i) => (v ? i + 1 : 0)).filter(Boolean);
  return on.length ? `lanes ${on.join(",")}` : null;
};
const glueText = (g: boolean[]) => {
  const on = g.map((v, i) => (v ? i + 1 : 0)).filter(Boolean);
  return on.length ? `${on.join(",")} mm` : null;
};

/** Short lines describing a prep, e.g. ["F Sweep D32 · R Sweep D32", "Yellow: F lanes 4,5 · R lanes 5", …]. */
export function prepSummary(p: Prep): string[] {
  const out: string[] = [];
  const tires = [p.front.tire && `F ${p.front.tire.label.split(" · ")[0]}`, p.rear.tire && `R ${p.rear.tire.label.split(" · ")[0]}`].filter(Boolean);
  if (tires.length) out.push(tires.join(" · "));
  const lanes = [lanesText(p.front.lanes) && `F ${lanesText(p.front.lanes)}`, lanesText(p.rear.lanes) && `R ${lanesText(p.rear.lanes)}`].filter(Boolean);
  if (p.sauce || lanes.length) out.push([p.sauce?.label.split(" · ")[0] ?? "Sauce", lanes.join(" · ")].filter(Boolean).join(": "));
  const glue = [glueText(p.front.glue) && `F ${glueText(p.front.glue)}`, glueText(p.rear.glue) && `R ${glueText(p.rear.glue)}`].filter(Boolean);
  if (glue.length) out.push(`Glue ${glue.join(" · ")}`);
  const soak = [p.soakMin != null && `soak ${p.soakMin}m`, p.warmer && `warmers${p.warmMin != null ? ` ${p.warmMin}m` : ""}${p.warmTemp != null ? ` @ ${p.warmTemp}°F` : ""}`].filter(Boolean);
  if (soak.length) out.push(soak.join(" · "));
  if (p.notes) out.push(p.notes);
  return out;
}
