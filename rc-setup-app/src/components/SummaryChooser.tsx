"use client";

import { useState, useTransition } from "react";
import { saveSummaryHidden } from "@/app/garage/summaryPrefs/actions";

export type ChooserGroup = { title: string; items: { key: string; label: string; indent?: boolean }[] };

/**
 * "Choose what shows": tick the values and boxes you want on this Summary. Saved for you, for every year of
 * this model (e.g. all X4s).
 */
export function SummaryChooser({
  family,
  familyLabel,
  groups,
  hidden,
  path,
  borrowedFrom,
}: {
  family: string;
  familyLabel: string;
  groups: ChooserGroup[];
  hidden: string[];
  path: string;
  borrowedFrom: string | null; // the family chassis whose Summary layout this one uses
}) {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(new Set(hidden));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const total = groups.reduce((n, g) => n + g.items.length, 0);

  const save = (next: Set<string>) => {
    setOff(next);
    start(async () => {
      setError(null);
      const r = await saveSummaryHidden(family, [...next], path);
      if (r.error) setError(r.error);
    });
  };
  const flip = (key: string) => {
    const next = new Set(off);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    save(next);
  };

  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="font-medium text-accent">
          {open ? "Done choosing" : "Choose what shows"}
        </button>
        {off.size > 0 && !open && <span>{off.size} hidden</span>}
        {borrowedFrom && <span>Layout from {borrowedFrom}</span>}
        {pending && <span>Saving…</span>}
        {error && <span className="text-red-300">{error}</span>}
      </div>
      {open && total > 0 && (
        <div className="mt-2 rounded-md border border-line bg-surface-1 p-3">
          <p className="mb-2 text-[11px] text-ink-muted">
            Untick what you don&apos;t want on the Summary. Saved for you, for every {familyLabel}.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {groups
              .filter((g) => g.items.length)
              .map((g) => (
                <fieldset key={g.title}>
                  <legend className="mb-1 font-mono text-[10px] uppercase tracking-wider text-ink-muted">{g.title}</legend>
                  <ul className="space-y-0.5">
                    {g.items.map((i) => (
                      <li key={i.key} className={i.indent ? "pl-5" : ""}>
                        <label className="flex items-center gap-2 text-sm text-ink-secondary">
                          <input type="checkbox" checked={!off.has(i.key)} onChange={() => flip(i.key)} />
                          {i.label}
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              ))}
          </div>
          <div className="mt-3 flex gap-3 text-xs">
            <button className="text-accent" disabled={pending} onClick={() => save(new Set())}>
              Show everything
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
