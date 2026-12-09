// Known products to fill My Parts entries from (researched Dec 2026 from manufacturer and retailer listings).
// Picking one fills brand, name, details and notes; you still choose the quantity and car.

import { AE_DIFF, AE_SHOCK } from "./fluidTables";

export type CatalogPart = {
  brand: string;
  name: string;
  details: Record<string, string>;
  notes?: string;
};

const NASCAR_PL = "Fits Losi NASCAR (2024–2025), 8mm hex. Set of 4.";

export const PART_CATALOG: Record<string, CatalogPart[]> = {
  tires: [
    // Gravity RC
    {
      brand: "Gravity RC",
      name: "G-Spec Type A",
      details: {
        position: "Front & rear",
        compound: "Type A",
        wheel: "Pre-mounted",
      },
      notes: "1/10 touring car rubber, asphalt. Set of 4.",
    },
    {
      brand: "Gravity RC",
      name: "G-Spec Type C",
      details: {
        position: "Front & rear",
        compound: "Type C",
        wheel: "White GT",
        partNo: "GRC132",
      },
      notes: "1/10 touring car rubber, carpet. Set of 4.",
    },
    {
      brand: "Gravity RC",
      name: "G-Spec Type F (foam)",
      details: {
        position: "Front & rear",
        compound: "Type F foam",
        wheel: "White 8-spoke",
        partNo: "GRC136",
      },
      notes: "1/10 touring car spec foam, carpet or asphalt. Set of 4.",
    },
    {
      brand: "Gravity RC",
      name: "USGT",
      details: {
        position: "Front & rear",
        wheel: "White 6-spoke",
        partNo: "GRC124",
      },
      notes: "USGT spec rubber, 12mm hex. Set of 4.",
    },
    {
      brand: "Gravity RC",
      name: "USGT (black wheels)",
      details: {
        position: "Front & rear",
        wheel: "Black GT spoke",
        partNo: "GRC124GTB",
      },
      notes: "USGT / FWD spec rubber. Set of 4.",
    },
    {
      brand: "Gravity RC",
      name: "G-Spec F1 set",
      details: { position: "Front & rear", wheel: "Black", partNo: "GRC138" },
      notes: "F1 rubber, 2 front + 2 rear. Best on hot asphalt.",
    },
    {
      brand: "Gravity RC",
      name: "G-Spec 1/12 set",
      details: { position: "Front & rear", compound: "Foam", partNo: "GRC140" },
      notes: "1/12 scale spec foam, carpet or asphalt. Set of 4.",
    },
    {
      brand: "Gravity RC",
      name: "G-Spec 1/12 front",
      details: {
        position: "Front",
        compound: "Ultra-dense foam",
        wheel: "Black nylon 6-spoke",
        partNo: "GRC141F",
      },
      notes: "1/12 scale. Pair.",
    },
    {
      brand: "Gravity RC",
      name: "G-Spec 1/12 rear",
      details: {
        position: "Rear",
        compound: "Foam",
        wheel: "Black nylon 6-spoke",
        partNo: "GRC141R",
      },
      notes: "1/12 scale. Pair.",
    },
    // Losi (stock Losi NASCAR tires)
    {
      brand: "Losi",
      name: "Goodyear Eagle Medium",
      details: {
        position: "Front & rear",
        compound: "Medium",
        size: "55 x 28mm",
        wheel: "Stock 8mm hex",
        partNo: "LOS-1914",
      },
      notes: "Losi NASCAR stock tire; medium for higher-grip tracks. Set of 4.",
    },
    {
      brand: "Losi",
      name: "Goodyear Eagle Soft",
      details: {
        position: "Front & rear",
        compound: "Soft",
        wheel: "Stock 8mm hex",
        partNo: "LOS-1937",
      },
      notes: "Losi NASCAR. Set of 4.",
    },
    // Pro-Line for the Losi NASCAR
    {
      brand: "Pro-Line",
      name: "Goodyear Eagle Soft (Primary)",
      details: {
        position: "Front & rear",
        compound: "Soft",
        wheel: "Gunmetal split-spoke",
        partNo: "PRO1030411",
      },
      notes: NASCAR_PL,
    },
    {
      brand: "Pro-Line",
      name: "Goodyear Eagle Option",
      details: {
        position: "Front & rear",
        compound: "Super soft",
        insert: "Open cell",
        size: "57 x 28mm",
        wheel: "Gunmetal split-spoke",
        partNo: "PRO1030410",
      },
      notes: NASCAR_PL,
    },
    {
      brand: "Pro-Line",
      name: "Goodyear Eagle Wet",
      details: {
        position: "Front & rear",
        compound: "Medium",
        insert: "Open cell",
        size: "54 x 28mm",
        wheel: "Gunmetal split-spoke",
        partNo: "PRO1028310",
      },
      notes: `Wet-weather tread. ${NASCAR_PL}`,
    },
    {
      brand: "Pro-Line",
      name: "Goodyear Eagle Dirt",
      details: {
        position: "Front & rear",
        wheel: "Gunmetal split-spoke",
        partNo: "PRO1030310",
      },
      notes: `Block dirt tread. ${NASCAR_PL}`,
    },
    {
      brand: "Pro-Line",
      name: "Goodyear Eagle Truck / Retro",
      details: {
        position: "Front & rear",
        insert: "Open cell",
        size: "57mm",
        wheel: "Black steel racing",
        partNo: "PRO1025910",
      },
      notes: `Truck Series / retro car tire. ${NASCAR_PL}`,
    },
    {
      brand: "Pro-Line",
      name: "Avenger (street)",
      details: {
        position: "Front & rear",
        compound: "Medium",
        wheel: "Overdrive gray",
        partNo: "PRO1030810",
      },
      notes: "Street tread. Fits Losi NASCAR, 8mm hex. Set of 4.",
    },
    {
      brand: "Pro-Line",
      name: "Fifty6 (foam)",
      details: {
        position: "Front & rear",
        compound: "Foam",
        wheel: "Circuit black",
        partNo: "PRO1031610",
      },
      notes: "Foam racing tire. Fits Losi NASCAR, 8mm hex. Set of 4.",
    },
    // JConcepts for the Losi NASCAR
    {
      brand: "JConcepts",
      name: "Smoothie 2",
      details: {
        position: "Front & rear",
        compound: "G3 (soft clay)",
        wheel: "Circle Track",
        partNo: "4190-3053916",
      },
      notes: "Slick. Fits Losi NASCAR. Pair.",
    },
    {
      brand: "JConcepts",
      name: "Dirt Trac",
      details: {
        position: "Front & rear",
        compound: "G3 (soft clay)",
        wheel: "Circle Track",
        partNo: "4194-3053916",
      },
      notes: "Block tread. Fits Losi NASCAR. Pair.",
    },
  ],
  diff_fluid: [
    // Kyosho diff gear grease
    {
      brand: "Kyosho",
      name: "Diff Gear Grease #1000 (1K)",
      details: {
        rating: "1K",
        cst: "1000",
        type: "Gear grease",
        partNo: "KYO96501",
      },
      notes:
        "Lightest: lets the wheels spin more independently for a looser, smoother diff.",
    },
    {
      brand: "Kyosho",
      name: "Diff Gear Grease #3000 (3K)",
      details: {
        rating: "3K",
        cst: "3000",
        type: "Gear grease",
        partNo: "KYO96502",
      },
      notes: "Light-to-medium tuning weight.",
    },
    {
      brand: "Kyosho",
      name: "Diff Gear Grease #5000 (5K)",
      details: {
        rating: "5K",
        cst: "5000",
        type: "Gear grease",
        partNo: "KYO96503",
      },
      notes: "Medium weight for general durability and balanced action.",
    },
    {
      brand: "Kyosho",
      name: "Diff Gear Grease #15000 (15K)",
      details: {
        rating: "15K",
        cst: "15000",
        type: "Gear grease",
        partNo: "KYO96504",
      },
      notes: "Heavier drag / locking effect.",
    },
    {
      brand: "Kyosho",
      name: "Diff Gear Grease #30000 (30K)",
      details: {
        rating: "30K",
        cst: "30000",
        type: "Gear grease",
        partNo: "KYO96505",
      },
      notes: "Thickest option for tighter locking action.",
    },
    // Associated Factory Team silicone diff fluid
    ...AE_DIFF.map((r) => ({
      brand: "Team Associated",
      name: `FT Silicone Diff Fluid ${r.label}`,
      details: {
        rating: r.label,
        cst: String(r.cst),
        type: "Silicone oil",
        partNo: r.partNo,
      },
    })),
  ],
  shock_oil: AE_SHOCK.map((r) => ({
    brand: "Team Associated",
    name: `FT Silicone Shock Fluid ${r.label}wt`,
    details: { weight: r.label, cst: String(r.cst), partNo: r.partNo },
  })),
  springs: [
    // Xray XLP springs for the X4 / X4F (higher C = stiffer)
    ...["2.5", "2.6", "2.7", "2.8", "2.9", "3.0"].map((c, i) => ({
      brand: "Xray",
      name: `XLP Spring C=${c}`,
      details: {
        rate: `C=${c}`,
        type: "Linear",
        position: "Front & rear",
        fits: "X4 / X4F",
        partNo: `#${308175 + i}`,
      },
      notes:
        "Xray X4 / X4F touring car shock spring. Higher C is stiffer. Pair.",
    })),
    ...[
      ["2.4–2.7", "#308164"],
      ["2.5–2.8", "#308165"],
      ["2.6–2.9", "#308166"],
    ].map(([c, no]) => ({
      brand: "Xray",
      name: `XLP Progressive Spring C=${c}`,
      details: {
        rate: `C=${c}`,
        type: "Progressive",
        position: "Front & rear",
        fits: "X4 / X4F",
        partNo: no,
      },
      notes:
        "Xray X4 / X4F touring car shock spring, progressive rate. Higher C is stiffer. Pair.",
    })),
  ],
};
