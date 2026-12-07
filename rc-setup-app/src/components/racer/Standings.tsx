"use client";

import { useEffect, useMemo, useState } from "react";
import type { RankingRef, StandingsTable } from "@/lib/liverc";

const MINE = "__mine";
const ALL = "__all";
const refKey = (r: RankingRef) => `${r.p}:${r.id}:${r.o ?? ""}`;

/**
 * Overall Results & Rankings, as LiveRC lists them (Final Results, Qual Points, round
 * rankings, multi-main results). Shows your classes by default; your rows are highlighted.
 */
export function Standings({ trackSlug, rankings, myNames }: { trackSlug: string; rankings: RankingRef[]; myNames: Set<string> }) {
  const [sel, setSel] = useState<string | null>(null);
  const current = rankings.find((r) => refKey(r) === sel) ?? rankings[0] ?? null;
  const [tables, setTables] = useState<StandingsTable[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cls, setCls] = useState<string>(MINE);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!current) return;
    const ac = new AbortController();
    setError(null);
    const q = new URLSearchParams({ track: trackSlug, p: current.p, id: current.id });
    if (current.o) q.set("o", current.o);
    fetch(`/api/liverc/standings?${q}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setTables(d.tables)))
      .catch(() => {});
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.p, current?.id, current?.o, trackSlug, tick]);

  const isMine = (t: StandingsTable) => {
    const di = t.columns.findIndex((c) => /driver/i.test(c));
    return di >= 0 && t.rows.some((r) => myNames.has(r[di]?.text.toUpperCase()));
  };
  const mineCount = tables?.filter(isMine).length ?? 0;
  const shown = useMemo(() => {
    if (!tables) return [];
    if (cls === ALL) return tables;
    if (cls === MINE) return mineCount ? tables.filter(isMine) : tables;
    return tables.filter((t) => t.title === cls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, cls, mineCount]);

  if (!rankings.length)
    return <p className="p-4 text-sm text-ink-muted">No results or rankings posted for this event yet.</p>;

  const titled = (tables ?? []).filter((t) => t.title);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface-0">
      <div className="flex flex-wrap gap-1.5 border-b border-line p-2" role="tablist" aria-label="Results and rankings">
        {rankings.map((r) => (
          <button
            key={refKey(r)}
            role="tab"
            aria-selected={current === r}
            onClick={() => {
              setSel(refKey(r));
              setTables(null);
            }}
            className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
              current === r ? "border-accent bg-accent/10 text-ink-primary" : "border-line text-ink-secondary hover:border-accent/40 hover:text-ink-primary"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {titled.length > 1 && (
        <div className="flex items-center gap-2 border-b border-line px-3 py-2 text-sm">
          <label htmlFor="standings-class" className="text-xs text-ink-muted">
            Class
          </label>
          <select
            id="standings-class"
            value={cls}
            onChange={(e) => setCls(e.target.value)}
            className="rounded-md border border-line bg-surface-2 px-2 py-1 text-sm text-ink-primary outline-none focus:border-accent"
          >
            {mineCount > 0 && <option value={MINE}>My classes ({mineCount})</option>}
            <option value={ALL}>All classes ({titled.length})</option>
            {titled.map((t) => (
              <option key={t.title} value={t.title}>
                {t.title}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {error && <p className="text-sm text-red-300">{error}</p>}
        {!tables && !error && <p className="text-sm text-ink-muted">Loading from LiveRC…</p>}
        {tables && shown.length === 0 && <p className="text-sm text-ink-muted">Nothing posted on this page yet.</p>}
        <div className="space-y-3">
          {shown.map((t, i) => (
            <StandingsBlock key={`${t.title}-${i}`} t={t} myNames={myNames} trackSlug={trackSlug} fallbackTitle={current?.label ?? ""} />
          ))}
        </div>
      </div>
    </div>
  );
}

function StandingsBlock({ t, myNames, trackSlug, fallbackTitle }: { t: StandingsTable; myNames: Set<string>; trackSlug: string; fallbackTitle: string }) {
  const di = t.columns.findIndex((c) => /driver/i.test(c));
  const numeric = (c: string) => /^(pos|#|seeded|points|result|seed)$/i.test(c);
  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface-1">
      <div className="px-3 py-2">
        <div className="text-sm font-medium text-ink-primary">{t.title || fallbackTitle}</div>
        {t.note && <div className="text-xs text-ink-muted">{t.note}</div>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-line text-left text-[11px] uppercase tracking-wide text-ink-muted">
              {t.columns.map((c, i) => (
                <th key={i} className={`whitespace-nowrap py-1 pr-3 font-normal ${i === 0 ? "pl-3" : ""}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r, ri) => {
              const me = di >= 0 && myNames.has(r[di]?.text.toUpperCase());
              return (
                <tr key={ri} className={`border-b border-line/60 last:border-0 ${me ? "bg-accent/15" : ""}`}>
                  {r.map((c, ci) => (
                    <td
                      key={ci}
                      className={`py-1.5 pr-3 ${ci === 0 ? "pl-3" : ""} ${
                        ci === di
                          ? `whitespace-nowrap ${me ? "font-medium text-accent" : "text-ink-primary"}`
                          : `${numeric(t.columns[ci]) ? "" : "font-mono text-xs"} whitespace-nowrap text-ink-secondary`
                      } ${c.bold ? "font-semibold text-ink-primary" : ""}`}
                    >
                      {c.resultId ? (
                        <a
                          href={`https://${trackSlug}.liverc.com/results/?p=view_race_result&id=${c.resultId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:text-accent"
                        >
                          {c.text}
                        </a>
                      ) : (
                        c.text
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
