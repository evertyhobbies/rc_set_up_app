"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Entry, HsRace } from "@/lib/liverc";

const ENTRY = "entry";

/**
 * The event's race lineups, as LiveRC lists them (Entry List, latest round … first round,
 * mains): pick one to see each race in it and who's in each heat. Your rows are highlighted.
 */
export function HeatInfo({
  trackSlug,
  eventId,
  heatSheets,
  myTx,
  defaultId,
  startFor,
  paused,
}: {
  trackSlug: string;
  eventId: string;
  heatSheets: { id: string; name: string }[];
  myTx: Set<string>;
  defaultId: string | null;
  startFor: (key: string) => number | null; // estimated start (ms) for races still to run
  paused: boolean;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const current = sel ?? defaultId ?? heatSheets[0]?.id ?? ENTRY;
  const [races, setRaces] = useState<HsRace[] | null>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const jumped = useRef<string | null>(null);

  // Refresh the open round every 30s (statuses change as races finish)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    setError(null);
    const url =
      current === ENTRY ? `/api/liverc/entries?track=${trackSlug}&event=${eventId}` : `/api/liverc/heatsheet?track=${trackSlug}&id=${current}`;
    fetch(url, { signal: ac.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        else if (current === ENTRY) setEntries(d.entries);
        else setRaces(d.races);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [current, trackSlug, eventId, tick]);

  // When a round opens, scroll to your first race in it
  useEffect(() => {
    if (current === ENTRY || !races || jumped.current === current) return;
    jumped.current = current;
    const el = scroller.current?.querySelector<HTMLElement>("[data-mine='1']");
    if (el && scroller.current) scroller.current.scrollTo({ top: el.offsetTop - 8, behavior: "smooth" });
    else scroller.current?.scrollTo({ top: 0 });
  }, [races, current]);

  const choose = (id: string) => {
    setSel(id);
    if (id === ENTRY) setEntries(null);
    else setRaces(null);
  };

  const options = [{ id: ENTRY, name: "Entry List" }, ...heatSheets];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface-0">
      <div className="flex flex-wrap gap-1.5 border-b border-line p-2" role="tablist" aria-label="Race lineups">
        {options.map((o) => (
          <button
            key={o.id}
            role="tab"
            aria-selected={current === o.id}
            onClick={() => choose(o.id)}
            className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
              current === o.id ? "border-accent bg-accent/10 text-ink-primary" : "border-line text-ink-secondary hover:border-accent/40 hover:text-ink-primary"
            }`}
          >
            {o.name}
          </button>
        ))}
        {heatSheets.length === 0 && <span className="px-2 py-1.5 text-sm text-ink-muted">No race lineups posted yet</span>}
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto p-3">
        {error && <p className="text-sm text-red-300">{error}</p>}
        {current === ENTRY ? (
          entries ? <EntryList entries={entries} myTx={myTx} /> : !error && <Loading />
        ) : races ? (
          <div className="space-y-3">
            {races.length === 0 && <p className="text-sm text-ink-muted">This lineup has no races.</p>}
            {races.map((r) => (
              <RaceBlock key={r.raceNo} r={r} hsId={current} trackSlug={trackSlug} myTx={myTx} start={startFor(`${current}:${r.raceNo}`)} paused={paused} />
            ))}
          </div>
        ) : (
          !error && <Loading />
        )}
      </div>
    </div>
  );
}

function Loading() {
  return <p className="text-sm text-ink-muted">Loading from LiveRC…</p>;
}

const len = (s: number | null) => (s === null ? "" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);

function RaceBlock({
  r,
  trackSlug,
  myTx,
  start,
  paused,
}: {
  r: HsRace;
  hsId: string;
  trackSlug: string;
  myTx: Set<string>;
  start: number | null;
  paused: boolean;
}) {
  const mine = r.drivers.some((d) => myTx.has(d.transponder));
  return (
    <div data-mine={mine ? "1" : undefined} className={`overflow-hidden rounded-md border ${mine ? "border-accent/60" : "border-line"} bg-surface-1`}>
      <div className="flex items-center gap-3 px-3 py-2">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded font-mono text-lg font-medium"
          style={{ background: r.color ?? "#2a3530", color: r.color && isLight(r.color) ? "#000" : "#fff" }}
          aria-label={`Race ${r.raceNo}`}
        >
          {r.raceNo}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-ink-primary">
            {r.className}
            {r.heat ? <span className="text-ink-secondary"> ({r.heat})</span> : null}
          </div>
          <div className="text-xs text-ink-muted">
            Length {len(r.lengthSec)} ·{" "}
            {r.status === "complete" ? (
              r.resultId ? (
                <a
                  href={`https://${trackSlug}.liverc.com/results/?p=view_race_result&id=${r.resultId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ink-secondary hover:text-accent"
                >
                  Complete · results ↗
                </a>
              ) : (
                "Complete"
              )
            ) : (
              <span className="text-warn">{r.statusText || "Not yet run"}</span>
            )}
            {start !== null && r.status !== "complete" && (
              <span className="text-accent">
                {" "}
                · {paused ? "after restart" : `about ${new Date(start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}
              </span>
            )}
          </div>
        </div>
      </div>
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="border-y border-line text-left text-[11px] uppercase tracking-wide text-ink-muted">
            <th className="w-10 px-3 py-1 font-normal">Pos</th>
            <th className="w-14 py-1 font-normal">Car</th>
            <th className="py-1 font-normal">Driver</th>
            <th className="hidden w-24 py-1 font-normal sm:table-cell">Tx #</th>
            <th className="w-14 py-1 font-normal">Seed</th>
            <th className="w-32 py-1 pr-3 font-normal sm:w-40">Seed result</th>
          </tr>
        </thead>
        <tbody>
          {r.drivers.map((d) => {
            const me = myTx.has(d.transponder);
            return (
              <tr key={`${d.carNo}-${d.transponder}`} className={`border-b border-line/60 last:border-0 ${me ? "bg-accent/15" : ""}`}>
                <td className="px-3 py-1.5 text-ink-muted">{d.pos}</td>
                <td className="py-1.5">
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-ink-muted px-1 font-mono text-xs text-ink-primary">
                    {d.carNo}
                  </span>
                </td>
                <td className={`truncate py-1.5 ${me ? "font-medium text-accent" : "text-ink-primary"}`}>{d.driver}</td>
                <td className="hidden py-1.5 font-mono text-xs text-ink-secondary sm:table-cell">{d.transponder}</td>
                <td className="py-1.5 text-ink-secondary">{d.seed}</td>
                <td className="py-1.5 pr-3 font-mono text-xs text-ink-secondary">{d.seedResult}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function isLight(hex: string) {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const n = parseInt(f, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

function EntryList({ entries, myTx }: { entries: Entry[]; myTx: Set<string> }) {
  const classes = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries) m.set(e.className, [...(m.get(e.className) ?? []), e]);
    // Your classes first
    return [...m.entries()].sort(
      ([, a], [, b]) => Number(b.some((e) => myTx.has(e.transponder))) - Number(a.some((e) => myTx.has(e.transponder))),
    );
  }, [entries, myTx]);

  if (!entries.length) return <p className="text-sm text-ink-muted">No entries yet.</p>;
  return (
    <div className="space-y-3">
      {classes.map(([name, list]) => (
        <div key={name} className="overflow-hidden rounded-md border border-line bg-surface-1">
          <div className="flex items-baseline justify-between px-3 py-2">
            <span className="text-sm font-medium text-ink-primary">{name}</span>
            <span className="text-xs text-ink-muted">{list.length} entries</span>
          </div>
          <table className="w-full text-sm">
            <tbody>
              {list.map((e) => {
                const me = myTx.has(e.transponder);
                return (
                  <tr key={`${e.transponder}-${e.carNo}`} className={`border-t border-line/60 ${me ? "bg-accent/15" : ""}`}>
                    <td className="w-12 px-3 py-1.5 text-ink-muted">{e.carNo}</td>
                    <td className={`py-1.5 ${me ? "font-medium text-accent" : "text-ink-primary"}`}>{e.driver}</td>
                    <td className="py-1.5 pr-3 text-right font-mono text-xs text-ink-secondary">{e.transponder}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
