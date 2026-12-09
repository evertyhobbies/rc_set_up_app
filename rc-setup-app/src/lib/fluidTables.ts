// Silicone fluid weight ↔ viscosity, from Associated Electrics' Factory Team conversion table.
// Shock fluid is sold by weight (wt) and diff fluid by thousands (5K = 5,000 cSt).

export type FluidRow = { partNo: string; label: string; cst: number };

export const AE_SHOCK: FluidRow[] = [
  { partNo: "5420", label: "10", cst: 100 },
  { partNo: "5427", label: "15", cst: 150 },
  { partNo: "5421", label: "20", cst: 200 },
  { partNo: "5424", label: "22.5", cst: 238 },
  { partNo: "5428", label: "25", cst: 275 },
  { partNo: "5426", label: "27.5", cst: 313 },
  { partNo: "5422", label: "30", cst: 350 },
  { partNo: "5432", label: "32.5", cst: 388 },
  { partNo: "5429", label: "35", cst: 425 },
  { partNo: "5433", label: "37.5", cst: 463 },
  { partNo: "5423", label: "40", cst: 500 },
  { partNo: "5434", label: "42.5", cst: 538 },
  { partNo: "5430", label: "45", cst: 575 },
  { partNo: "5438", label: "47.5", cst: 613 },
  { partNo: "5435", label: "50", cst: 650 },
  { partNo: "5431", label: "55", cst: 725 },
  { partNo: "5436", label: "60", cst: 800 },
  { partNo: "5437", label: "70", cst: 900 },
  { partNo: "5425", label: "80", cst: 1000 },
];

export const AE_DIFF: FluidRow[] = [
  { partNo: "5451", label: "2K", cst: 2000 },
  { partNo: "5452", label: "3K", cst: 3000 },
  { partNo: "5444", label: "4K", cst: 4000 },
  { partNo: "5453", label: "5K", cst: 5000 },
  { partNo: "5446", label: "6K", cst: 6000 },
  { partNo: "5454", label: "7K", cst: 7000 },
  { partNo: "5455", label: "10K", cst: 10000 },
  { partNo: "5447", label: "15K", cst: 15000 },
  { partNo: "5456", label: "20K", cst: 20000 },
  { partNo: "5457", label: "30K", cst: 30000 },
  { partNo: "5458", label: "60K", cst: 60000 },
  { partNo: "5448", label: "80K", cst: 80000 },
  { partNo: "5459", label: "100K", cst: 100000 },
  { partNo: "5461", label: "200K", cst: 200000 },
  { partNo: "5463", label: "500K", cst: 500000 },
  { partNo: "5465", label: "1M", cst: 1000000 },
];

const num = (s: string) => parseFloat(String(s).replace(",", "."));

/** Shock oil weight → cSt (AE table), or null when it isn't a listed weight. */
export function shockCst(wt: string) {
  const n = num(String(wt).replace(/wt/i, ""));
  return AE_SHOCK.find((r) => num(r.label) === n)?.cst ?? null;
}
/** cSt → AE shock weight, or null. */
export function shockWt(cst: string) {
  const n = num(cst);
  return AE_SHOCK.find((r) => r.cst === n)?.label ?? null;
}

/** Diff fluid rating ("5K", "#5000", "5000", "1M") → cSt. */
export function diffCst(rating: string) {
  const s = String(rating).trim().replace(/^#/, "").replace(/,/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!m) return null;
  const n =
    parseFloat(m[1]) *
    (m[2]?.toLowerCase() === "k"
      ? 1000
      : m[2]?.toLowerCase() === "m"
        ? 1_000_000
        : 1);
  return n >= 100 ? Math.round(n) : null;
}
