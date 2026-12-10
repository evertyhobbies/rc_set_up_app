"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** The most recent run of practice days with no more than `gap` days between them (an event / race weekend). */
export function latestEvent(dates: string[], gap = 2): string[] {
  const sorted = [...new Set(dates)].sort();
  if (!sorted.length) return [];
  const out = [sorted[sorted.length - 1]];
  for (let i = sorted.length - 2; i >= 0; i--) {
    const diff = (new Date(`${out[0]}T12:00:00`).getTime() - new Date(`${sorted[i]}T12:00:00`).getTime()) / 86400000;
    if (diff > gap + 1) break;
    out.unshift(sorted[i]);
  }
  return out;
}

export function selectionLabel(sel: string[]) {
  if (!sel.length) return "Pick days";
  const s = [...sel].sort();
  if (s.length === 1) return fmt(s[0]);
  return `${fmt(s[0])} – ${fmt(s[s.length - 1])} · ${s.length} days`;
}

/**
 * A button that opens a month calendar. Days you ran on are highlighted and selectable;
 * other practice days at the track are marked. Tap days to add/remove them.
 */
export function DayPicker({
  myDays,
  trackDays,
  selected,
  onChange,
  onClose,
  extraNote,
}: {
  myDays: Map<string, number>; // date → your runs that day
  trackDays: Map<string, number>; // date → sessions at the track
  selected: string[];
  onChange: (days: string[]) => void;
  onClose?: () => void; // called when the calendar closes (to save the choice once)
  extraNote?: string; // an extra legend line
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const latestMine = useMemo(() => [...myDays.keys()].sort().pop() ?? new Date().toISOString().slice(0, 10), [myDays]);
  const [view, setView] = useState(() => latestMine.slice(0, 7));
  const sel = useMemo(() => new Set(selected), [selected]);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) onClose?.();
    wasOpen.current = open;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setView((selected.length ? [...selected].sort().pop()! : latestMine).slice(0, 7)), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const [y, m] = view.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const daysIn = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysIn }, (_, i) => iso(y, m - 1, i + 1))];
  const shift = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    setView(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  const monthName = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const inMonth = [...myDays.keys()].filter((d) => d.startsWith(view));
  const toggle = (d: string) => onChange(sel.has(d) ? selected.filter((x) => x !== d) : [...selected, d].sort());

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-2 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden className="text-ink-muted">
          <rect x="1.5" y="2.5" width="13" height="12" rx="1.5" stroke="currentColor" />
          <path d="M1.5 6h13M5 1v3M11 1v3" stroke="currentColor" />
        </svg>
        {selectionLabel(selected)}
        <span className="text-ink-muted">▾</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-72 rounded-md border border-line bg-surface-1 p-3 shadow-xl shadow-black/50" role="dialog" aria-label="Pick days to analyze">
          <div className="mb-2 flex items-center justify-between">
            <button onClick={() => shift(-1)} className="rounded px-2 py-0.5 text-lg text-ink-secondary hover:text-ink-primary" aria-label="Previous month">
              ‹
            </button>
            <span className="text-sm font-medium text-ink-primary">{monthName}</span>
            <button onClick={() => shift(1)} className="rounded px-2 py-0.5 text-lg text-ink-secondary hover:text-ink-primary" aria-label="Next month">
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="text-[10px] text-ink-muted">
                {w}
              </span>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={i} />;
              const mine = myDays.get(d) ?? 0;
              const track = trackDays.get(d) ?? 0;
              const on = sel.has(d);
              const day = Number(d.slice(8));
              return (
                <button
                  key={d}
                  disabled={!mine}
                  onClick={() => toggle(d)}
                  title={mine ? `${mine} of your runs · ${track} sessions at the track` : track ? `${track} sessions at the track (none of yours)` : "No practice"}
                  className={`relative flex h-8 flex-col items-center justify-center rounded text-xs transition-colors ${
                    on
                      ? "bg-accent font-medium text-on-accent"
                      : mine
                        ? "border border-accent/60 text-ink-primary hover:bg-accent/15"
                        : track
                          ? "text-ink-secondary"
                          : "text-ink-muted/50"
                  }`}
                >
                  {day}
                  {(mine > 0 || track > 0) && (
                    <span className={`absolute bottom-0.5 h-1 w-1 rounded-full ${on ? "bg-surface-0" : mine ? "bg-accent" : "bg-ink-muted"}`} />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-2 space-y-0.5 text-[10px] text-ink-muted">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm border border-accent/60" /> You ran · tap to add or remove
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-1 w-1 rounded-full bg-ink-muted" /> Practice at the track, none of your runs
            </div>
            {extraNote && <div>{extraNote}</div>}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-2 text-xs">
            <button className="text-accent" onClick={() => onChange(latestEvent([...myDays.keys()]))}>
              Latest event
            </button>
            {inMonth.length > 0 && (
              <button className="text-accent" onClick={() => onChange([...new Set([...selected, ...inMonth])].sort())}>
                All of {first.toLocaleDateString(undefined, { month: "short" })}
              </button>
            )}
            <button className="text-ink-muted hover:text-ink-primary" onClick={() => onChange([])}>
              Clear
            </button>
            <button className="ml-auto rounded bg-accent px-2.5 py-0.5 font-medium text-on-accent" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
