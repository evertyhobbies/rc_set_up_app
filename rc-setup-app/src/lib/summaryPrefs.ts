// Keys for what a racer can hide on the Summary. Shared by server and client.
import type { Zone } from "./summarySlots";
import { BLOCK_KEYS, type BlockKey, type BlocksOff, type SummaryExtras } from "./summaryBlocks";

/** A value around the drawing */
export const valueKeyOf = (zone: Zone | string, label: string) => `v:${zone}:${label}`;
/** A box beside the drawing: gearing, electronics, tires, body */
export const boxKeyOf = (box: "gearing" | BlockKey) => `b:${box}`;
/** A value inside one of those boxes */
export const fieldKeyOf = (block: BlockKey, field: string) => `f:${block}:${field}`;

/** The Summary extras without the boxes and values the racer hid. */
export function hideExtras(x: SummaryExtras, hidden: Set<string>): SummaryExtras {
  if (!hidden.size) return x;
  const blocks = { ...x.blocks };
  const off: BlocksOff = { ...x.off };
  for (const k of BLOCK_KEYS) {
    if (hidden.has(boxKeyOf(k))) delete blocks[k];
    const gone = [...hidden].filter((h) => h.startsWith(`f:${k}:`)).map((h) => h.slice(k.length + 3));
    if (gone.length) off[k] = [...new Set([...(off[k] ?? []), ...gone])];
  }
  return { ...x, gearing: hidden.has(boxKeyOf("gearing")) ? null : x.gearing, blocks, off };
}
