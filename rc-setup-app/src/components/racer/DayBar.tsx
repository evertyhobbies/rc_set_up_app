"use client";

import { useEffect, useMemo, useState } from "react";
import type { PracticeDate, PracticeMonth } from "@/lib/liverc";
import { useDashboardDays } from "./DashboardDays";

const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * The dashboard's days: the track's practice days for a month (sessions at the track) and the event's race
 * days. Tap to add or remove; the picked days drive the insights panel and the Open practice list.
 */
export function DayBar({ trackSlug }: { trackSlug: string }) {
  const { days, eventDays, raceDays, setDays } = useDashboardDays();
  const [month, setMonth] = useState<string | null>(null);
  const [months, setMonths] = useState<PracticeMonth[]>([]);
  const [dates, setDates] = useState<PracticeDate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = localToday();

  // Open on the month of the latest picked day
  useEffect(() => {
    if (month === null && days?.length) setMonth(days[days.length - 1].slice(0, 7));
  }, [days, month]);

  useEffect(() => {
    if (month === null) return;
    const ac = new AbortController();
    setDates(null);
    fetch(`/api/liverc/practice-dates?track=${trackSlug}&month=${month}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return setError(d.error);
        setError(null);
        setMonths(d.months);
        setDates(d.dates);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [trackSlug, month]);

  // Practice days at the track plus the event's days in this month, newest first
  const chips = useMemo(() => {
    const m = new Map<string, { date: string; sessions: number | null }>();
    for (const d of dates ?? []) m.set(d.date, { date: d.date, sessions: d.sessions });
    for (const d of [...eventDays, ...(days ?? [])]) if (month && d.startsWith(month) && !m.has(d)) m.set(d, { date: d, sessions: null });
    return [...m.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [dates, eventDays, days, month]);

  const picked = new Set(days ?? []);
  const toggle = (d: string) => {
    if (!days) return;
    if (picked.has(d)) {
      if (days.length > 1) setDays(days.filter((x) => x !== d));
    } else setDays([...days, d]);
  };
  const isEvent = !!eventDays.length && (days ?? []).join(",") === eventDays.join(",");
  const monthOptions = months.length ? months : month ? [{ value: month, label: month }] : [];

  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-ink-primary">Days</span>
        {monthOptions.length > 0 && (
          <select
            aria-label="Month"
            value={month ?? ""}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-md border border-line bg-surface-2 px-2 py-1 text-sm text-ink-primary outline-none focus:border-accent"
          >
            {monthOptions.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {error && <p className="text-xs text-red-300">{error}</p>}
      {(!days || (!dates && !error)) && <p className="text-xs text-ink-muted">Loading days…</p>}
      {days && dates && chips.length === 0 && <p className="text-xs text-ink-muted">No practice or racing this month.</p>}
      {days && chips.length > 0 && (
        <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
          {chips.map((c) => {
            const on = picked.has(c.date);
            const race = raceDays.includes(c.date);
            return (
              <button
                key={c.date}
                onClick={() => toggle(c.date)}
                aria-pressed={on}
                title={on && days.length === 1 ? "At least one day stays picked" : on ? "Remove this day" : "Add this day"}
                className={`rounded-md border px-2.5 py-1 text-left text-xs transition-colors ${
                  on ? "border-accent bg-accent/10 text-ink-primary" : "border-line text-ink-secondary hover:border-accent/40"
                }`}
              >
                {label(c.date)}
                {c.date === today && <span className="ml-1 text-accent">today</span>}
                {race && <span className="ml-1 rounded bg-accent/20 px-1 text-[10px] text-accent">race</span>}
                {c.sessions !== null && <span className="ml-1 text-ink-muted">· {c.sessions}</span>}
              </button>
            );
          })}
        </div>
      )}
      {days && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
          <span>
            {days.length} day{days.length === 1 ? "" : "s"} picked
            {days.length > 1 ? ` · ${label(days[0])} – ${label(days[days.length - 1])}` : ""}
          </span>
          {eventDays.length > 0 && !isEvent && (
            <button onClick={() => setDays(eventDays)} className="text-accent hover:underline">
              Event days
            </button>
          )}
          {days.length > 1 && (
            <button onClick={() => setDays([days[days.length - 1]])} className="hover:text-ink-primary">
              Just {label(days[days.length - 1])}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
