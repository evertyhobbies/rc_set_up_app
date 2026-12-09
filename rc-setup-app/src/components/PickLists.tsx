import type { PickOption } from "@/lib/catalogPicks";

/**
 * The suggestion lists setup boxes point at (list="catpick-<category>"): catalog items plus the racer's own
 * parts. Render once per page.
 */
export function PickLists({ picks }: { picks: Record<string, PickOption[]> }) {
  return (
    <>
      {Object.entries(picks).map(([c, list]) => (
        <datalist key={c} id={`catpick-${c}`}>
          {list.map((o, i) => (
            <option key={i} value={o.value} label={o.label}>
              {o.label}
            </option>
          ))}
        </datalist>
      ))}
    </>
  );
}
