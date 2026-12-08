// Areas of a custom (in-app) setup sheet, laid out around the model's drawing.
// Shared by server and client.

export const AREAS = ["front", "front_wheels", "rear_wheels", "rear", "general"] as const;
export type Area = (typeof AREAS)[number];
export type Wheel = "FL" | "FR" | "RL" | "RR";

export const AREA_INFO: Record<Area, { label: string; hint: string; scope: "axle_front" | "axle_rear" | "corner" | "car"; wheels: Wheel[] }> = {
  front: { label: "Front", hint: "One value, shown above the car", scope: "axle_front", wheels: [] },
  front_wheels: { label: "Front wheels", hint: "A value for each front wheel, shown beside it", scope: "corner", wheels: ["FL", "FR"] },
  rear_wheels: { label: "Rear wheels", hint: "A value for each rear wheel, shown beside it", scope: "corner", wheels: ["RL", "RR"] },
  rear: { label: "Rear", hint: "One value, shown below the car", scope: "axle_rear", wheels: [] },
  general: { label: "General", hint: "Gearing, electronics, weight and anything else, shown at the bottom", scope: "car", wheels: [] },
};

export type FieldType = "number" | "text" | "select";
export type CustomField = { id: string; label: string; unit: string | null; type: FieldType; options: string[] };
export type CustomArea = { key: Area; sectionId: string; fields: CustomField[] };

/** Quick-add ideas per area: [label, unit] */
export const SUGGESTIONS: Record<Area, [string, string | null][]> = {
  front: [
    ["Ride height", "mm"], ["Camber", "°"], ["Toe", "°"], ["Caster", "°"], ["Downstop", "mm"], ["Spring", null],
    ["Shock oil", "cSt"], ["Shock piston", null], ["Anti-roll bar", null], ["Steering", null],
  ],
  front_wheels: [
    ["Ride height", "mm"], ["Camber", "°"], ["Corner weight", "g"], ["Tire", null], ["Tire diameter", "mm"],
    ["Spring", null], ["Shock oil", "cSt"], ["Shock length", "mm"], ["Toe", "°"],
  ],
  rear_wheels: [
    ["Ride height", "mm"], ["Camber", "°"], ["Corner weight", "g"], ["Tire", null], ["Tire diameter", "mm"],
    ["Spring", null], ["Shock oil", "cSt"], ["Shock length", "mm"], ["Toe", "°"],
  ],
  rear: [
    ["Ride height", "mm"], ["Camber", "°"], ["Toe", "°"], ["Downstop", "mm"], ["Spring", null], ["Shock oil", "cSt"],
    ["Shock piston", null], ["Anti-roll bar", null], ["Diff", null], ["Diff oil", "cSt"],
  ],
  general: [
    ["Motor", null], ["Timing", "°"], ["Pinion", "T"], ["Spur", "T"], ["FDR", null], ["Battery", null],
    ["ESC profile", null], ["Body", null], ["Weight", "g"], ["Left side weight", "%"], ["Track temp", "°F"],
  ],
};
