// Electronics, Tires and Body blocks on the Summary. Shared by server and client.
import type { GearingConfig } from "./gearing";
import type { PickOption } from "./catalogPicks";

export type BlockKey = "electronics" | "tires" | "body";
/** part: picked from the parts catalog (any text allowed); carDefault: shown when blank, from the garage car */
export type BlockField = {
  key: string;
  label: string;
  unit: string | null;
  kind: "number" | "text" | "part";
  part?: string; // parts catalog category
  carDefault?: "motor" | "esc" | "body";
  box?: RegExp; // guess for a PDF sheet box
};

export const BLOCKS: Record<
  BlockKey,
  { label: string; hint: string; fields: BlockField[] }
> = {
  electronics: {
    label: "Electronics",
    hint: "Motor, ESC, timing, ESC profile and battery. Motor and ESC start from the garage car's.",
    fields: [
      {
        key: "motor",
        label: "Motor",
        unit: null,
        kind: "part",
        part: "motors",
        carDefault: "motor",
        box: /^motor$|motor-?(name|model)/i,
      },
      {
        key: "esc",
        label: "ESC",
        unit: null,
        kind: "part",
        part: "escs",
        carDefault: "esc",
        box: /^esc$|speed-?control/i,
      },
      {
        key: "timing",
        label: "Timing",
        unit: "°",
        kind: "number",
        box: /timing/i,
      },
      {
        key: "esc_profile",
        label: "ESC profile",
        unit: null,
        kind: "text",
        box: /profile/i,
      },
      {
        key: "battery",
        label: "Battery",
        unit: null,
        kind: "part",
        part: "batteries",
        box: /battery|lipo/i,
      },
    ],
  },
  tires: {
    label: "Tires",
    hint: "Front and rear tire, insert, diameters and sauce, picked from the parts catalog.",
    fields: [
      {
        key: "front_tire",
        label: "Front tire",
        unit: null,
        kind: "part",
        part: "tires",
        box: /fr-?tire|front-?tire/i,
      },
      {
        key: "rear_tire",
        label: "Rear tire",
        unit: null,
        kind: "part",
        part: "tires",
        box: /re-?tire|rear-?tire/i,
      },
      {
        key: "insert",
        label: "Insert",
        unit: null,
        kind: "text",
        box: /insert/i,
      },
      {
        key: "front_diameter",
        label: "Front Ø",
        unit: "mm",
        kind: "number",
        box: /fr-?(tire-?)?dia/i,
      },
      {
        key: "rear_diameter",
        label: "Rear Ø",
        unit: "mm",
        kind: "number",
        box: /re-?(tire-?)?dia/i,
      },
      {
        key: "sauce",
        label: "Sauce",
        unit: null,
        kind: "part",
        part: "sauce",
        box: /sauce|additive|traction/i,
      },
    ],
  },
  body: {
    label: "Body",
    hint: "Body, wing, body height and weight. The body starts from the garage car's.",
    fields: [
      {
        key: "body",
        label: "Body",
        unit: null,
        kind: "part",
        part: "bodies",
        carDefault: "body",
        box: /^body$|body-?(name|type|shell)/i,
      },
      {
        key: "wing",
        label: "Wing",
        unit: null,
        kind: "text",
        box: /wing|spoiler/i,
      },
      {
        key: "body_height",
        label: "Body height",
        unit: "mm",
        kind: "number",
        box: /body-?(height|post)/i,
      },
      {
        key: "body_weight",
        label: "Body weight",
        unit: "g",
        kind: "number",
        box: /body-?weight/i,
      },
    ],
  },
};
export const BLOCK_KEYS = Object.keys(BLOCKS) as BlockKey[];

/** Shown blocks: block → field key → template field id. */
export type BlocksConfig = Partial<Record<BlockKey, Record<string, string>>>;

export function parseBlocks(v: unknown): BlocksConfig {
  const out: BlocksConfig = {};
  if (!v || typeof v !== "object") return out;
  for (const k of BLOCK_KEYS) {
    const m = (v as Record<string, unknown>)[k];
    if (!m || typeof m !== "object") continue;
    const ids: Record<string, string> = {};
    for (const f of BLOCKS[k].fields) {
      const id = (m as Record<string, unknown>)[f.key];
      if (typeof id === "string") ids[f.key] = id;
    }
    if (Object.keys(ids).length === BLOCKS[k].fields.length) out[k] = ids;
  }
  return out;
}

/** Values switched off in a shown block, by block (stored in the same json under "_off"). */
export type BlocksOff = Partial<Record<BlockKey, string[]>>;

export function parseBlocksOff(v: unknown): BlocksOff {
  const raw =
    v && typeof v === "object" ? (v as Record<string, unknown>)._off : null;
  const out: BlocksOff = {};
  if (!raw || typeof raw !== "object") return out;
  for (const k of BLOCK_KEYS) {
    const list = (raw as Record<string, unknown>)[k];
    if (Array.isArray(list))
      out[k] = list.filter(
        (x): x is string =>
          typeof x === "string" && BLOCKS[k].fields.some((f) => f.key === x),
      );
  }
  return out;
}

/** Everything the Summary shows next to the drawing besides the sheet itself. */
export type SummaryExtras = {
  gearing: GearingConfig | null;
  blocks: BlocksConfig;
  /** Values switched off within shown blocks */
  off: BlocksOff;
  /** Suggestions by part category (the parts catalog) for the part pickers and matching sheet boxes */
  picks: Record<string, PickOption[]>;
  /** The garage car's motor, ESC and body, shown when a setup leaves them blank */
  carDefaults: Partial<Record<"motor" | "esc" | "body", string>>;
};

/** Every field id the extras write to (for validating dashboard drafts). */
export function extraFieldIds(x: Pick<SummaryExtras, "gearing" | "blocks">) {
  const ids = x.gearing
    ? [x.gearing.pinion, x.gearing.spur, x.gearing.internal]
    : [];
  for (const m of Object.values(x.blocks)) if (m) ids.push(...Object.values(m));
  return ids;
}

/** Whether any extra block is switched on. */
export const hasExtras = (
  x: Pick<SummaryExtras, "gearing" | "blocks"> | null | undefined,
) => !!x && (!!x.gearing || Object.keys(x.blocks).length > 0);
