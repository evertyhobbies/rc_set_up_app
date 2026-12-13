import { brandAndName } from "./partNames";
// Setup pickers fed from the parts catalog (everyone's entries + the racer's own), so a setup can name a
// shock oil, spring, diff fluid, tire, sauce, body, motor or ESC without typing it. Shared by server and client.

/** `photo`: the catalog part's reference photo, when it has one. */
export type PickOption = { value: string; label: string; photo?: string };

/** Link to a catalog part's photo; `v` (its saved time) makes each version cacheable for good. */
export const partPhotoUrl = (id: string, v: number) =>
  `/api/catalog/parts/${id}/photo?v=${v}`;
export type PickCategory =
  "shock_oil" | "springs" | "diff_fluid" | "tires" | "sauce" | "bodies" | "motors" | "escs";
export const PICK_CATEGORIES: PickCategory[] = [
  "shock_oil",
  "springs",
  "diff_fluid",
  "tires",
  "sauce",
  "bodies",
  "motors",
  "escs",
];

type PartLike = {
  brand: string | null;
  name: string;
  details: Record<string, string>;
  id?: string;
  photoV?: number | null;
};

/** What a part puts in a setup box, and how it's shown in the list. */
export function pickOption(category: string, p: PartLike): PickOption | null {
  const d = p.details ?? {};
  const brand = p.brand ?? "";
  const no = d.partNo ? ` · ${d.partNo.replace(/^#?/, "#")}` : "";
  switch (category) {
    case "shock_oil": // the sheets hold cSt
      if (!d.cst && !d.weight) return null;
      return {
        value: d.cst || `${d.weight}wt`,
        label: `${d.weight ? `${d.weight}wt` : `${d.cst} cSt`} · ${brand}${no}`,
      };
    case "diff_fluid":
      if (!d.cst && !d.rating) return null;
      return {
        value: d.cst || d.rating,
        label: `${d.rating || d.cst} · ${brand}${d.type ? ` ${d.type.toLowerCase()}` : ""}${no}`,
      };
    case "springs": // "C=2.6" → "C2.6", the way the sheets write it
      if (!d.rate) return null;
      return {
        value: d.rate.replace(/\s*=\s*/, "").replace(/\s+/g, ""),
        label: `${brandAndName(brand, p.name)}${d.type ? ` (${d.type.toLowerCase()})` : ""}${no}`,
      };
    case "motors":
    case "escs": {
      const value = brandAndName(brand, p.name);
      return { value, label: [d.wind, d.type, d.partNo].filter(Boolean).join(" · ") || brand };
    }
    default: {
      const value = brandAndName(brand, p.name);
      return {
        value,
        label:
          [d.compound, d.position, d.partNo].filter(Boolean).join(" · ") ||
          brand,
      };
    }
  }
}

/** Your own parts first, then the catalog; one entry per value+label. */
export function pickOptions(
  category: string,
  mine: PartLike[] = [],
  catalog: PartLike[] = [],
): PickOption[] {
  const out: PickOption[] = [];
  const seen = new Set<string>();
  for (const p of [...mine, ...catalog]) {
    const o = pickOption(category, p);
    if (!o) continue;
    const photo = p.id && p.photoV ? partPhotoUrl(p.id, p.photoV) : undefined;
    const key = o.value + "|" + o.label;
    if (seen.has(key)) {
      // Your own copy of a catalog part still shows the catalog's photo
      const prev = out.find((x) => x.value + "|" + x.label === key);
      if (prev && !prev.photo && photo) prev.photo = photo;
      continue;
    }
    seen.add(key);
    out.push(photo ? { ...o, photo } : o);
  }
  return out;
}

/** Which catalog a setup field draws from, by its label (or PDF box name). */
export function pickCategoryFor(
  label: string | null | undefined,
): PickCategory | null {
  const l = String(label ?? "").toLowerCase();
  if (!l) return null;
  if (/shock.?oil|shock.?fluid|damper.?oil/.test(l)) return "shock_oil";
  if (/spring/.test(l)) return "springs";
  if (
    /diff/.test(l) &&
    !/height|ratio|pinion|spur|position|pulley|type/.test(l)
  )
    return "diff_fluid";
  if (/^oil\b|\boil$/.test(l)) return "shock_oil";
  if (/sauce|additive/.test(l)) return "sauce";
  if (/^(front |rear )?(tire|tyre)s?$/.test(l)) return "tires";
  if (/^body$/.test(l)) return "bodies";
  return null;
}

export const pickListId = (c: string) => `catpick-${c}`;

/** The photo for whatever a box holds, matched by value (the first option with a photo). */
export function photoFor(options: PickOption[] | undefined, value: string) {
  const v = value.trim().toLowerCase();
  if (!v || !options) return undefined;
  return options.find((o) => o.photo && o.value.toLowerCase() === v)?.photo;
}

/** A catalog part as a picker choice (garage motor, ESC, body…): `mine` = the racer added it themselves. */
export type CatalogChoice = { id: string; label: string; text: string; mine: boolean; photo?: string };

/** "Reedy Blackbox 510R · 21.5T": brand, name and the one detail that tells entries apart. */
export function catalogChoice(p: {
  id: string;
  brand: string | null;
  name: string;
  details: Record<string, string> | null;
  mine: boolean;
  photoV?: number | null;
}): CatalogChoice {
  const d = p.details ?? {};
  const text = brandAndName(p.brand, p.name);
  const extra = d.wind || d.amps || d.thickness || d.partNo;
  return {
    id: p.id,
    text,
    label: extra && !text.includes(extra) ? `${text} · ${extra}` : text,
    mine: p.mine,
    ...(p.photoV ? { photo: partPhotoUrl(p.id, p.photoV) } : {}),
  };
}
