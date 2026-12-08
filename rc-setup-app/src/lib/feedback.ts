// How a practice run felt. Shared by server and client.

/** −3…+3 (negative = left label, 0 = neutral), or null when not set */
export type Scale = number | null;
export type Feedback = {
  rating: number | null; // 1–10
  notes: string;
  entry: Scale; // understeer (−) ↔ oversteer (+)
  mid: Scale;
  exit: Scale;
  response: Scale; // too smooth ↔ too aggressive
  grip: Scale; // too little ↔ too much
  drivability: Scale; // hard ↔ easy
};

export const BALANCE = [
  ["entry", "Entry"],
  ["mid", "Mid"],
  ["exit", "Exit"],
] as const;
export const FEEL = [
  ["response", "Response", "Too smooth", "Too aggressive"],
  ["grip", "Grip", "Too little", "Too much"],
  ["drivability", "Drivability", "Hard", "Easy"],
] as const;
export const RATING_BANDS = [
  { label: "Bad", from: 1, to: 3 },
  { label: "Workable", from: 4, to: 6 },
  { label: "Good", from: 7, to: 8 },
  { label: "Dialled", from: 9, to: 10 },
] as const;

const scale = (v: unknown): Scale => (typeof v === "number" && Number.isInteger(v) && v >= -3 && v <= 3 ? v : null);

export function emptyFeedback(): Feedback {
  return { rating: null, notes: "", entry: null, mid: null, exit: null, response: null, grip: null, drivability: null };
}

export function normalizeFeedback(v: unknown): Feedback {
  const o = (v ?? {}) as Record<string, unknown>;
  const r = o.rating;
  return {
    rating: typeof r === "number" && Number.isInteger(r) && r >= 1 && r <= 10 ? r : null,
    notes: typeof o.notes === "string" ? o.notes.slice(0, 2000) : "",
    entry: scale(o.entry),
    mid: scale(o.mid),
    exit: scale(o.exit),
    response: scale(o.response),
    grip: scale(o.grip),
    drivability: scale(o.drivability),
  };
}

/** Plain-words reading of a balance value, e.g. "mild understeer". */
export function balanceWords(v: Scale) {
  if (v === null) return null;
  if (v === 0) return "neutral";
  return `${["slight", "some", "a lot of"][Math.abs(v) - 1]} ${v < 0 ? "understeer" : "oversteer"}`;
}
