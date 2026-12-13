// Keeping the parts catalog's names consistent: brands snap to the spelling already in use, names get tidied, and
// a racer's part is matched against everyone's list before it's suggested. Shared by server and client.

/** Other ways racers write a brand → the catalog's spelling. */
const BRAND_ALIASES: Record<string, string> = {
  ae: "Team Associated",
  associated: "Team Associated",
  teamassociated: "Team Associated",
  tamiyausa: "Tamiya",
  hw: "Hobbywing",
  muchmoreracing: "Muchmore",
  orion: "Team Orion",
  gravity: "Gravity RC",
  proline: "Pro-Line",
  proform: "Protoform",
  jc: "JConcepts",
  jconcept: "JConcepts",
  xrayrc: "Xray",
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "team associated", "TeamAssociated" or "AE" → "Team Associated", when that's a brand the catalog knows. */
export function canonicalBrand(brand: string, known: string[]): { brand: string; known: boolean } {
  const b = brand.trim().replace(/\s+/g, " ");
  if (!b) return { brand: "", known: true };
  const k = squash(b);
  const hit = known.find((x) => squash(x) === k);
  if (hit) return { brand: hit, known: true };
  const alias = BRAND_ALIASES[k];
  if (alias) return { brand: known.find((x) => squash(x) === squash(alias)) ?? alias, known: true };
  return { brand: b, known: false };
}

/** Tidy a name: no repeated brand at the start, single spaces, "30 WT" → "30wt", "10 k" → "10K". */
export function tidyName(name: string, brand: string): string {
  let n = name.trim().replace(/\s+/g, " ");
  if (brand && n.toLowerCase().startsWith(brand.toLowerCase() + " ")) n = n.slice(brand.length + 1);
  return n
    .replace(/(\d)\s*(wt|w)\b\.?/gi, "$1wt")
    .replace(/(\d)\s*k\b/gi, "$1K")
    .replace(/(\d)\s*t\b/gi, "$1T")
    .replace(/(\d)\s*cst\b/gi, "$1 cSt");
}

/** The spec that makes two parts the same thing within a brand (30wt shock oil, a C=2.6 spring, a 21.5T…). */
function specOf(category: string, d: Record<string, string>): string | null {
  const v = (x?: string) => (x ? squash(x) : "");
  switch (category) {
    case "shock_oil":
      return v(d.cst) || v(d.weight) || null;
    case "diff_fluid":
      return v(d.cst) || v(d.rating) || null;
    case "springs":
      return d.rate ? `${v(d.rate)}|${v(d.type)}|${v(d.fits)}` : null;
    default:
      return null;
  }
}

type Comparable = { id: string; category: string; brand: string; name: string; details: Record<string, string> };

/** Everyone's entries that look like the same part, best match first, with why. */
export function likelyDuplicates<T extends Comparable>(p: Comparable, everyone: T[]) {
  const out: { part: T; why: string }[] = [];
  const pn = squash(p.details.partNo ?? "");
  const brand = squash(p.brand);
  const name = squash(tidyName(p.name, p.brand));
  const spec = specOf(p.category, p.details);
  for (const e of everyone) {
    if (e.id === p.id || e.category !== p.category) continue;
    const sameBrand = squash(e.brand) === brand;
    if (pn && squash(e.details.partNo ?? "") === pn) out.push({ part: e, why: "same part #" });
    else if (sameBrand && squash(tidyName(e.name, e.brand)) === name) out.push({ part: e, why: "same name" });
    else if (sameBrand && spec && specOf(e.category, e.details) === spec) out.push({ part: e, why: "same spec" });
    else if (sameBrand && name.length > 3 && (squash(e.name).includes(name) || name.includes(squash(e.name))))
      out.push({ part: e, why: "similar name" });
  }
  const rank = ["same part #", "same name", "same spec", "similar name"];
  return out.sort((a, b) => rank.indexOf(a.why) - rank.indexOf(b.why));
}

/** "JDR" + "25.5 Spec Brushless" → "JDR 25.5 Spec Brushless", without doubling a brand the name already starts with. */
export function brandAndName(brand: string | null | undefined, name: string): string {
  const b = (brand ?? "").trim();
  const n = name.trim();
  if (!b) return n;
  return n.toLowerCase() === b.toLowerCase() || n.toLowerCase().startsWith(b.toLowerCase() + " ") ? n : `${b} ${n}`;
}
