"use client";

import { useState } from "react";
import { AE_DIFF, AE_SHOCK } from "@/lib/fluidTables";

/** Shock or diff fluid weight ↔ cSt, from Associated's Factory Team conversion table. */
export function FluidReference({ which }: { which: "shock" | "diff" }) {
  const [open, setOpen] = useState(false);
  const rows = which === "shock" ? AE_SHOCK : AE_DIFF;
  return (
    <div className="rounded-xl border border-line bg-surface-1">
      <button
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-ink-primary"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span>
          {which === "shock"
            ? "Shock oil weight ↔ cSt"
            : "Diff fluid rating ↔ cSt"}
          <span className="ml-2 text-xs text-ink-muted">
            Associated Factory Team table
          </span>
        </span>
        <span className="text-ink-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="border-t border-line px-4 py-3">
          <div className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
            {rows.map((r, i) => (
              <div
                key={r.partNo}
                className="flex items-baseline justify-between gap-2 border-b border-line/60 py-1 text-sm"
              >
                <span className="font-mono text-ink-primary">
                  {r.label}
                  {which === "shock" ? "wt" : ""}
                </span>
                <span className="font-mono text-ink-secondary">
                  {r.cst.toLocaleString()} cSt
                </span>
                <span className="hidden w-12 text-right font-mono text-[10px] text-ink-muted sm:inline">
                  #{r.partNo}
                </span>
                {i === 0 && <span className="sr-only">thinnest</span>}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-muted">
            {which === "shock"
              ? "Thinner at the top, thicker at the bottom. Typing a listed weight fills in its cSt (and the other way round). Rule of thumb: for every 10°F warmer, go about 2.5wt thicker; 10°F cooler, 2.5wt thinner."
              : "1K = 1,000 cSt. Typing a rating like 5K or #5000 fills in its cSt. Other brands label by cSt too, so their numbers line up."}
          </p>
        </div>
      )}
    </div>
  );
}
