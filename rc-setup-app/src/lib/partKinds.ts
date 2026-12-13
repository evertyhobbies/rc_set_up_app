import { diffCst, shockCst, shockWt } from "./fluidTables";

/** Parts catalog categories and the extra fields each one keeps (stored in catalog_parts.details). */
export type PartField = {
  key: string;
  label: string;
  placeholder: string;
  options?: string[];
  width?: "sm" | "md";
  suffix?: string;
  multiline?: boolean;
};

export type PartKind = {
  key: string;
  label: string; // tab
  one: string; // "motor"
  namePlaceholder: string;
  brands: string[]; // suggestions; your own brands are added as you use them
  fields: PartField[];
  /**
   * Fill related fields as you type one (e.g. shock oil weight → cSt). Returns the fields to set; the form only
   * sets a field that's empty or was filled this way, never one you typed yourself.
   */
  fill?: (key: string, value: string) => Record<string, string>;
  /** A lookup table shown on the tab */
  reference?: "shock" | "diff";
};

export const PART_KINDS: PartKind[] = [
  {
    key: "motors",
    label: "Motors",
    one: "motor",
    namePlaceholder: "Model, e.g. Vector X20",
    brands: [
      "Reedy",
      "Trinity",
      "Hobbywing",
      "Muchmore",
      "Fantom",
      "LRP",
      "Team Orion",
      "Yokomo",
      "ProTek",
      "Tekin",
      "Team Powers",
      "SkyRC",
    ],
    fields: [
      { key: "wind", label: "Wind", placeholder: "21.5T", width: "sm" },
      { key: "kv", label: "kV", placeholder: "kV (optional)", width: "sm" },
      {
        key: "type",
        label: "Type",
        placeholder: "Type",
        options: ["Brushless sensored", "Brushless sensorless", "Brushed"],
        width: "md",
      },
      {
        key: "rotor",
        label: "Rotor",
        placeholder: "Rotor, e.g. 12.5mm",
        width: "sm",
      },
    ],
  },
  {
    key: "escs",
    label: "Speed Controllers",
    one: "speed controller",
    namePlaceholder: "Model, e.g. XR10 Pro G2",
    brands: [
      "Hobbywing",
      "Tekin",
      "LRP",
      "Reedy",
      "Muchmore",
      "Team Orion",
      "Yokomo",
      "Team Powers",
      "SkyRC",
      "Castle Creations",
    ],
    fields: [
      {
        key: "firmware",
        label: "Firmware",
        placeholder: "Firmware / version",
        width: "md",
      },
      {
        key: "profile",
        label: "Profile",
        placeholder: "Profile, e.g. Blinky / Stock",
        width: "md",
      },
    ],
  },
  {
    key: "batteries",
    label: "Batteries",
    one: "battery",
    namePlaceholder: "Name, e.g. 6000mAh 2S Shorty",
    brands: [
      "Reedy",
      "Trinity",
      "SMC",
      "Gens Ace",
      "Team Orion",
      "ProTek",
      "Fantom",
      "LRP",
      "Muchmore",
      "Yeah Racing",
      "Venom",
    ],
    fields: [
      {
        key: "capacity",
        label: "Capacity",
        placeholder: "mAh, e.g. 6000",
        width: "sm",
        suffix: "mAh",
      },
      {
        key: "cells",
        label: "Cells",
        placeholder: "Cells",
        options: ["1S", "2S", "3S", "4S"],
        width: "sm",
      },
      {
        key: "chem",
        label: "Type",
        placeholder: "Type",
        options: ["LiPo", "LiHV", "LiFe", "NiMH"],
        width: "sm",
      },
      {
        key: "case",
        label: "Case",
        placeholder: "Case",
        options: ["Shorty", "Stick", "Saddle", "Square"],
        width: "sm",
      },
      {
        key: "crating",
        label: "C rating",
        placeholder: "C rating",
        width: "sm",
        suffix: "C",
      },
      {
        key: "ir",
        label: "Internal resistance",
        placeholder: "IR, e.g. 1.8mΩ",
        width: "sm",
      },
    ],
  },
  {
    key: "tires",
    label: "Tires",
    one: "tire",
    namePlaceholder: "Compound / model, e.g. D32",
    brands: [
      "Sweep",
      "JConcepts",
      "Pro-Line",
      "Losi",
      "Solaris",
      "Ride",
      "Schumacher",
      "Gravity RC",
      "Contact",
      "Matrix",
      "Xpress",
      "Volante",
      "AKA",
    ],
    fields: [
      {
        key: "position",
        label: "Position",
        placeholder: "Position",
        options: ["Front & rear", "Front", "Rear"],
        width: "md",
      },
      {
        key: "compound",
        label: "Compound",
        placeholder: "Compound, e.g. soft",
        width: "sm",
      },
      {
        key: "insert",
        label: "Insert",
        placeholder: "Insert, e.g. medium",
        width: "md",
      },
      {
        key: "size",
        label: "Size",
        placeholder: "Size, e.g. 24mm",
        width: "sm",
      },
      { key: "wheel", label: "Wheel", placeholder: "Wheel / rim", width: "md" },
      { key: "partNo", label: "Part #", placeholder: "Part #", width: "sm" },
    ],
  },
  {
    key: "sauce",
    label: "Tire Sauce",
    one: "tire sauce",
    namePlaceholder: "Name, e.g. Mighty Gripper Yellow",
    brands: [
      "Mighty Gripper",
      "Paragon",
      "SXT",
      "Trinity",
      "Sweep",
      "Track Dope",
      "JConcepts",
      "Muchmore",
    ],
    fields: [
      {
        key: "variant",
        label: "Variant",
        placeholder: "Color / variant",
        width: "md",
      },
      {
        key: "surface",
        label: "Surface",
        placeholder: "Surface",
        options: ["Carpet", "Asphalt", "Both"],
        width: "sm",
      },
      {
        key: "usage",
        label: "Details & when to use",
        placeholder:
          "How you apply it (amount, how long it sits, wipe off) and when to use it (track, grip, temperature)",
        multiline: true,
      },
    ],
  },
  {
    key: "bodies",
    label: "Bodies",
    one: "body",
    namePlaceholder: "Model, e.g. Mazda 6 / Speed6",
    brands: [
      "Bittydesign",
      "Zoo Racing",
      "Protoform",
      "Blitz",
      "Xray",
      "PF Racing",
      "Mon-Tech",
      "Leadfinger",
    ],
    fields: [
      {
        key: "thickness",
        label: "Thickness",
        placeholder: "Thickness",
        options: ["Light", "Standard", "Heavy"],
        width: "sm",
      },
      { key: "wing", label: "Wing", placeholder: "Wing", width: "md" },
      {
        key: "paint",
        label: "Paint",
        placeholder: "Paint / scheme",
        width: "md",
      },
    ],
  },
  {
    key: "diff_fluid",
    label: "Diff Fluid",
    one: "diff fluid",
    namePlaceholder: "Name, e.g. Silicone Diff Fluid 5K",
    brands: [
      "Team Associated",
      "Kyosho",
      "Xray",
      "Mugen Seiki",
      "Yokomo",
      "TLR",
      "Muchmore",
      "Flash Point",
      "Mon-Tech",
      "Awesomatix",
    ],
    fields: [
      {
        key: "rating",
        label: "Rating",
        placeholder: "Rating, e.g. 5K or #5000",
        width: "sm",
      },
      {
        key: "cst",
        label: "Viscosity",
        placeholder: "cSt, e.g. 5000",
        width: "sm",
        suffix: " cSt",
      },
      {
        key: "type",
        label: "Type",
        placeholder: "Type",
        options: ["Silicone oil", "Gear grease"],
        width: "sm",
      },
      {
        key: "size",
        label: "Size",
        placeholder: "Size, e.g. 2oz",
        width: "sm",
      },
      { key: "partNo", label: "Part #", placeholder: "Part #", width: "sm" },
    ],
    fill: (key, value): Record<string, string> => {
      if (key !== "rating") return {};
      const c = diffCst(value);
      return { cst: c ? String(c) : "" };
    },
    reference: "diff",
  },
  {
    key: "shock_oil",
    label: "Shock Oil",
    one: "shock oil",
    namePlaceholder: "Name, e.g. Silicone Shock Fluid 30wt",
    brands: [
      "Team Associated",
      "Xray",
      "Kyosho",
      "Mugen Seiki",
      "Yokomo",
      "TLR",
      "Muchmore",
      "Flash Point",
      "Awesomatix",
      "Mon-Tech",
    ],
    fields: [
      {
        key: "weight",
        label: "Weight",
        placeholder: "Weight, e.g. 30",
        width: "sm",
        suffix: "wt",
      },
      {
        key: "cst",
        label: "Viscosity",
        placeholder: "cSt, e.g. 350",
        width: "sm",
        suffix: " cSt",
      },
      {
        key: "size",
        label: "Size",
        placeholder: "Size, e.g. 2oz",
        width: "sm",
      },
      { key: "partNo", label: "Part #", placeholder: "Part #", width: "sm" },
    ],
    // Weight ↔ cSt from the AE table
    fill: (key, value): Record<string, string> => {
      if (key === "weight") {
        const c = shockCst(value);
        return { cst: c ? String(c) : "" };
      }
      if (key === "cst") {
        const w = shockWt(value);
        return { weight: w ?? "" };
      }
      return {};
    },
    reference: "shock",
  },
  {
    key: "springs",
    label: "Springs",
    one: "spring set",
    namePlaceholder: "Name, e.g. XLP Spring C=2.6",
    brands: [
      "Xray",
      "Team Associated",
      "Awesomatix",
      "Mugen Seiki",
      "Yokomo",
      "Infinity",
      "Schumacher",
      "TLR",
      "Kyosho",
      "Sweep",
    ],
    fields: [
      {
        key: "rate",
        label: "Rate",
        placeholder: "Rate, e.g. C=2.6",
        width: "sm",
      },
      {
        key: "type",
        label: "Type",
        placeholder: "Type",
        options: ["Linear", "Progressive"],
        width: "sm",
      },
      {
        key: "position",
        label: "Position",
        placeholder: "Position",
        options: ["Front & rear", "Front", "Rear"],
        width: "md",
      },
      {
        key: "fits",
        label: "Fits",
        placeholder: "Fits, e.g. X4 / X4F",
        width: "md",
      },
      {
        key: "color",
        label: "Color",
        placeholder: "Color / marking",
        width: "sm",
      },
      { key: "partNo", label: "Part #", placeholder: "Part #", width: "sm" },
    ],
  },
];

export const partKind = (key: string) =>
  PART_KINDS.find((k) => k.key === key) ?? null;
