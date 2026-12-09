// Bulk parts catalog as CSV: the template, export and the parser for uploads. Shared by server and client.
import { PART_KINDS, partKind } from "./partKinds";

/** Every column: category, brand, name, each category's own fields, notes. */
export const CSV_COLUMNS: string[] = [
  "category",
  "brand",
  "name",
  ...[
    ...new Set(
      PART_KINDS.flatMap((k) =>
        k.fields.filter((f) => !f.multiline).map((f) => f.key),
      ),
    ),
  ],
  ...[
    ...new Set(
      PART_KINDS.flatMap((k) =>
        k.fields.filter((f) => f.multiline).map((f) => f.key),
      ),
    ),
  ],
  "notes",
];

export type CsvPart = {
  category: string;
  brand: string;
  name: string;
  details: Record<string, string>;
  notes: string;
};

const cell = (v: string) =>
  /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

export function toCsv(
  parts: {
    category: string;
    brand: string;
    name: string;
    details: Record<string, string>;
    notes?: string | null;
  }[],
) {
  const lines = [CSV_COLUMNS.join(",")];
  for (const p of parts)
    lines.push(
      CSV_COLUMNS.map((c) =>
        cell(
          c === "category"
            ? p.category
            : c === "brand"
              ? p.brand
              : c === "name"
                ? p.name
                : c === "notes"
                  ? (p.notes ?? "")
                  : (p.details[c] ?? ""),
        ),
      ).join(","),
    );
  return lines.join("\r\n") + "\r\n";
}

/** RFC 4180-ish CSV → rows of cells (quotes, doubled quotes, newlines in quotes). */
export function parseCsvRows(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') ((cur += '"'), i++);
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") (row.push(cur), (cur = ""));
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cur);
      out.push(row);
      row = [];
      cur = "";
    } else cur += ch;
  }
  if (cur !== "" || row.length) (row.push(cur), out.push(row));
  return out.filter((r) => r.some((c) => c.trim() !== ""));
}

/** The category key for a cell: the key itself, or the tab name ("Shock Oil"). */
export function categoryKey(v: string) {
  const t = v.trim().toLowerCase();
  return (
    PART_KINDS.find(
      (k) =>
        k.key === t || k.label.toLowerCase() === t || k.one.toLowerCase() === t,
    )?.key ?? null
  );
}

/** Parse an upload: good rows and per-line problems. Columns are matched by header name, in any order. */
export function parseCatalogCsv(text: string): {
  parts: (CsvPart & { line: number })[];
  errors: { line: number; message: string }[];
} {
  const rows = parseCsvRows(text);
  const errors: { line: number; message: string }[] = [];
  if (!rows.length)
    return { parts: [], errors: [{ line: 1, message: "The file is empty" }] };
  const header = rows[0].map((h) =>
    h.trim().toLowerCase().replace(/\s+/g, "_"),
  );
  const at = (name: string) => header.indexOf(name.toLowerCase());
  if (at("category") < 0 || at("name") < 0)
    return {
      parts: [],
      errors: [
        {
          line: 1,
          message:
            "The first row needs at least category and name columns (use the template)",
        },
      ],
    };
  const parts: (CsvPart & { line: number })[] = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (c: string) => (at(c) >= 0 ? (r[at(c)] ?? "").trim() : "");
    const category = categoryKey(get("category"));
    if (!category)
      return errors.push({
        line,
        message: `Unknown category "${get("category")}"`,
      });
    const name = get("name").slice(0, 120);
    if (!name) return errors.push({ line, message: "No name" });
    const kind = partKind(category)!;
    const details: Record<string, string> = {};
    for (const f of kind.fields) {
      const v = get(f.key);
      if (v) details[f.key] = v.slice(0, f.multiline ? 2000 : 120);
    }
    parts.push({
      line,
      category,
      brand: get("brand").slice(0, 60),
      name,
      details,
      notes: get("notes").slice(0, 1000),
    });
  });
  return { parts, errors };
}

/** A starting file: the header and one example row per category. */
export function templateCsv() {
  const ex = (
    category: string,
    brand: string,
    name: string,
    details: Record<string, string>,
    notes = "",
  ) => ({ category, brand, name, details, notes });
  return toCsv([
    ex("shock_oil", "Team Associated", "FT Silicone Shock Fluid 30wt", {
      weight: "30",
      cst: "350",
      size: "2oz",
      partNo: "5422",
    }),
    ex(
      "diff_fluid",
      "Kyosho",
      "Diff Gear Grease #5000 (5K)",
      { rating: "5K", cst: "5000", type: "Gear grease", partNo: "KYO96503" },
      "Medium weight, balanced action",
    ),
    ex("springs", "Xray", "XLP Spring C=2.6", {
      rate: "C=2.6",
      type: "Linear",
      position: "Front & rear",
      fits: "X4 / X4F",
      partNo: "#308176",
    }),
    ex(
      "tires",
      "Gravity RC",
      "G-Spec Type C",
      {
        position: "Front & rear",
        compound: "Type C",
        wheel: "White GT",
        partNo: "GRC132",
      },
      "1/10 touring, carpet. Set of 4.",
    ),
    ex("sauce", "Mighty Gripper", "Yellow", {
      variant: "Yellow",
      surface: "Carpet",
      usage: "Thin coat, 10 minutes, wipe off",
    }),
    ex("bodies", "Bittydesign", "Porsche 911 GT3 R", {
      thickness: "Light",
      wing: "Standard",
    }),
    ex("motors", "Reedy", "Sonic 540-M4 21.5", {
      wind: "21.5T",
      type: "Brushless sensored",
    }),
    ex("escs", "Hobbywing", "XR10 Pro G2", { firmware: "", profile: "Stock" }),
    ex("batteries", "Reedy", "6000mAh 2S Shorty", {
      capacity: "6000",
      cells: "2S",
      chem: "LiHV",
      case: "Shorty",
    }),
  ]);
}

/** Instructions to paste into an AI chat along with the template. */
export function aiPrompt() {
  const kinds = PART_KINDS.map(
    (k) =>
      `- ${k.key} (${k.label}): ${k.fields
        .map(
          (f) =>
            `${f.key}${f.options ? ` [one of: ${f.options.join(", ")}]` : ""}${f.suffix ? ` (number, ${f.suffix.trim()})` : ""}`,
        )
        .join(", ")}`,
  ).join("\n");
  return `Fill in this CSV for my RC parts catalog. Keep the header row exactly as it is and add one row per product.

Columns: ${CSV_COLUMNS.join(", ")}.
- category: one of ${PART_KINDS.map((k) => k.key).join(", ")}.
- brand and name: as the manufacturer lists them (put sizes/weights in the name too, e.g. "Silicone Shock Fluid 30wt").
- Leave a column empty when it doesn't apply to that category. Use these columns per category:
${kinds}
- partNo: the manufacturer's part number.
- shock_oil: cst is the viscosity in centistokes; diff_fluid: rating like 5K or #5000, cst like 5000.
- springs: rate as printed, e.g. C=2.6 or 3.0 lb.
- notes: one short line (what it's for, set size, fitment).
Only include real products you can confirm from the manufacturer or a retailer listing, and return the whole CSV.`;
}
