// Areas of a custom (in-app) setup sheet, laid out around the model's drawing.
// Shared by server and client.

export const AREAS = ["front", "front_wheels", "middle", "rear_wheels", "rear", "general"] as const;
export type Area = (typeof AREAS)[number];
/** FL/FR/RL/RR: beside a wheel; L/R: the left/right side between the wheels (Middle) */
export type Wheel = "FL" | "FR" | "RL" | "RR" | "L" | "R";
/** Which side a wheel/middle setting is on; null = both sides */
export type Side = "left" | "right" | null;

export const AREA_INFO: Record<Area, { label: string; hint: string; scope: "axle_front" | "axle_rear" | "corner" | "car"; wheels: Wheel[] }> = {
  front: { label: "Front", hint: "One value, shown above the car", scope: "axle_front", wheels: [] },
  front_wheels: { label: "Front wheels", hint: "Beside the front wheels: a value for each, or for the left or right one only", scope: "corner", wheels: ["FL", "FR"] },
  middle: { label: "Middle", hint: "Between the front and rear wheels, a value for each side (or one side only)", scope: "corner", wheels: ["L", "R"] },
  rear_wheels: { label: "Rear wheels", hint: "Beside the rear wheels: a value for each, or for the left or right one only", scope: "corner", wheels: ["RL", "RR"] },
  rear: { label: "Rear", hint: "One value, shown below the car", scope: "axle_rear", wheels: [] },
  general: { label: "General", hint: "Gearing, electronics, weight and anything else, shown at the bottom", scope: "car", wheels: [] },
};

export type FieldType = "number" | "text" | "select";
export type CustomField = { id: string; label: string; unit: string | null; type: FieldType; options: string[]; side: Side };

const LEFT: Wheel[] = ["FL", "RL", "L"];

/** The wheels/sides a setting in this area holds a value for (all of the area's, or just the left or right). */
export function wheelsOf(area: Area, side: Side): Wheel[] {
  const all = AREA_INFO[area].wheels;
  return side === "left" ? all.filter((w) => LEFT.includes(w)) : side === "right" ? all.filter((w) => !LEFT.includes(w)) : all;
}
export const isLeft = (w: Wheel) => LEFT.includes(w);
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
  middle: [
    ["Side weight", "g"], ["Ballast", "g"], ["Battery position", null], ["Chassis stiffener", null], ["Side pod", null],
    ["Body mount", null], ["Wheelbase", "mm"],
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
