/** My Parts categories and the extra fields each one keeps (stored in parts.details). */
export type PartField = { key: string; label: string; placeholder: string; options?: string[]; width?: "sm" | "md"; suffix?: string; multiline?: boolean };

export type PartKind = {
  key: string;
  label: string; // tab
  one: string; // "motor"
  namePlaceholder: string;
  brands: string[]; // suggestions; your own brands are added as you use them
  fields: PartField[];
};

export const PART_KINDS: PartKind[] = [
  {
    key: "motors",
    label: "Motors",
    one: "motor",
    namePlaceholder: "Model, e.g. Vector X20",
    brands: ["Reedy", "Trinity", "Hobbywing", "Muchmore", "Fantom", "LRP", "Team Orion", "Yokomo", "ProTek", "Tekin", "Team Powers", "SkyRC"],
    fields: [
      { key: "wind", label: "Wind", placeholder: "21.5T", width: "sm" },
      { key: "kv", label: "kV", placeholder: "kV (optional)", width: "sm" },
      { key: "type", label: "Type", placeholder: "Type", options: ["Brushless sensored", "Brushless sensorless", "Brushed"], width: "md" },
      { key: "rotor", label: "Rotor", placeholder: "Rotor, e.g. 12.5mm", width: "sm" },
    ],
  },
  {
    key: "escs",
    label: "Speed Controllers",
    one: "speed controller",
    namePlaceholder: "Model, e.g. XR10 Pro G2",
    brands: ["Hobbywing", "Tekin", "LRP", "Reedy", "Muchmore", "Team Orion", "Yokomo", "Team Powers", "SkyRC", "Castle Creations"],
    fields: [
      { key: "firmware", label: "Firmware", placeholder: "Firmware / version", width: "md" },
      { key: "profile", label: "Profile", placeholder: "Profile, e.g. Blinky / Stock", width: "md" },
    ],
  },
  {
    key: "batteries",
    label: "Batteries",
    one: "battery",
    namePlaceholder: "Name, e.g. 6000mAh 2S Shorty",
    brands: ["Reedy", "Trinity", "SMC", "Gens Ace", "Team Orion", "ProTek", "Fantom", "LRP", "Muchmore", "Yeah Racing", "Venom"],
    fields: [
      { key: "capacity", label: "Capacity", placeholder: "mAh, e.g. 6000", width: "sm", suffix: "mAh" },
      { key: "cells", label: "Cells", placeholder: "Cells", options: ["1S", "2S", "3S", "4S"], width: "sm" },
      { key: "chem", label: "Type", placeholder: "Type", options: ["LiPo", "LiHV", "LiFe", "NiMH"], width: "sm" },
      { key: "case", label: "Case", placeholder: "Case", options: ["Shorty", "Stick", "Saddle", "Square"], width: "sm" },
      { key: "crating", label: "C rating", placeholder: "C rating", width: "sm", suffix: "C" },
      { key: "ir", label: "Internal resistance", placeholder: "IR, e.g. 1.8mΩ", width: "sm" },
    ],
  },
  {
    key: "tires",
    label: "Tires",
    one: "tire",
    namePlaceholder: "Compound / model, e.g. D32",
    brands: ["Sweep", "JConcepts", "Pro-Line", "Losi", "Solaris", "Ride", "Schumacher", "Gravity RC", "Contact", "Matrix", "Xpress", "Volante", "AKA"],
    fields: [
      { key: "position", label: "Position", placeholder: "Position", options: ["Front & rear", "Front", "Rear"], width: "md" },
      { key: "compound", label: "Compound", placeholder: "Compound, e.g. soft", width: "sm" },
      { key: "insert", label: "Insert", placeholder: "Insert, e.g. medium", width: "md" },
      { key: "size", label: "Size", placeholder: "Size, e.g. 24mm", width: "sm" },
      { key: "wheel", label: "Wheel", placeholder: "Wheel / rim", width: "md" },
      { key: "partNo", label: "Part #", placeholder: "Part #", width: "sm" },
    ],
  },
  {
    key: "sauce",
    label: "Tire Sauce",
    one: "tire sauce",
    namePlaceholder: "Name, e.g. Mighty Gripper Yellow",
    brands: ["Mighty Gripper", "Paragon", "SXT", "Trinity", "Sweep", "Track Dope", "JConcepts", "Muchmore"],
    fields: [
      { key: "variant", label: "Variant", placeholder: "Color / variant", width: "md" },
      { key: "surface", label: "Surface", placeholder: "Surface", options: ["Carpet", "Asphalt", "Both"], width: "sm" },
      {
        key: "usage",
        label: "Details & when to use",
        placeholder: "How you apply it (amount, how long it sits, wipe off) and when to use it (track, grip, temperature)",
        multiline: true,
      },
    ],
  },
  {
    key: "bodies",
    label: "Bodies",
    one: "body",
    namePlaceholder: "Model, e.g. Mazda 6 / Speed6",
    brands: ["Bittydesign", "Zoo Racing", "Protoform", "Blitz", "Xray", "PF Racing", "Mon-Tech", "Leadfinger"],
    fields: [
      { key: "thickness", label: "Thickness", placeholder: "Thickness", options: ["Light", "Standard", "Heavy"], width: "sm" },
      { key: "wing", label: "Wing", placeholder: "Wing", width: "md" },
      { key: "paint", label: "Paint", placeholder: "Paint / scheme", width: "md" },
    ],
  },
];

export const partKind = (key: string) => PART_KINDS.find((k) => k.key === key) ?? null;
