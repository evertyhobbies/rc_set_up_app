"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyze, bySetup, type Analysis, type ClassBest, type HistSession, type SessionMetrics } from "@/lib/practiceAnalysis";
import type { SetupChange, SetupRef } from "@/lib/practicePinTypes";
import type { SyncProgress } from "@/lib/practiceSync";
import { DayPicker, latestEvent } from "./DayPicker";

type Tx = { number: string; classLabel: string | null; carLabel: string | null };

const f3 = (n: number) => (Number.isFinite(n) ? n.toFixed(3) : "–");
const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const monthLabel = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" });

/**
 * Analysis of all your practice runs on one transponder at the selected track:
 * syncs history from LiveRC into the app, then shows trends, day-by-day changes and insights.
 */
export function PracticeAnalysis({ txs }: { txs: Tx[] }) {
  const [tx, setTx] = useState(txs[0]?.number ?? "");
  const [days, setDays] = useState<string[] | null>(null); // selected practice days; null = not chosen yet
  const [monthsBack, setMonthsBack] = useState(6);
  const [sync, setSync] = useState<SyncProgress | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hist, setHist] = useState<{
    sessions: HistSession[];
    classBest: ClassBest;
    trackDays: { date: string; sessions: number }[];
    setups?: Record<string, SetupRef>;
    changes?: Record<string, SetupChange[]>;
  } | null>(null);
  const run = useRef(0);

  const loadHistory = useCallback(async (t: string) => {
    const r = await fetch(`/api/racer/practice/history?tx=${t}`, { cache: "no-store" });
    const d = await r.json();
    if (d.error) setError(d.error);
    else setHist(d);
  }, []);

  const doSync = useCallback(
    async (months: number) => {
      const id = ++run.current;
      setSyncing(true);
      setError(null);
      try {
        for (let i = 0; i < 60 && id === run.current; i++) {
          const r = await fetch("/api/racer/practice/sync", { method: "POST", body: JSON.stringify({ months }) });
          const d = await r.json();
          if (d.error) {
            setError(d.error);
            break;
          }
          setSync(d);
          if (d.done) break;
        }
      } catch {
        setError("Couldn't reach the app. Check your connection.");
      }
      if (id === run.current) setSyncing(false);
    },
    [],
  );

  // Sync on open, then load the selected transponder's history
  useEffect(() => {
    doSync(monthsBack).then(() => loadHistory(tx));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthsBack]);
  useEffect(() => {
    setHist(null);
    setDays(null);
    loadHistory(tx);
  }, [tx, loadHistory]);

  // Default to your latest event: the most recent run of practice days close together
  useEffect(() => {
    if (hist && days === null && hist.sessions.length) setDays(latestEvent(hist.sessions.map((x) => x.date)));
  }, [hist, days]);

  const myDays = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of hist?.sessions ?? []) m.set(x.date, (m.get(x.date) ?? 0) + 1);
    return m;
  }, [hist]);
  const trackDays = useMemo(() => new Map((hist?.trackDays ?? []).map((d) => [d.date, d.sessions])), [hist]);
  useEffect(() => {
    if (!syncing) loadHistory(tx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncing]);

  const analysis: Analysis | null = useMemo(() => {
    if (!hist) return null;
    const pick = new Set(days ?? []);
    return analyze(
      hist.sessions.filter((s) => pick.has(s.date)),
      hist.classBest,
    );
  }, [hist, days]);

  const t = txs.find((x) => x.number === tx);

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-surface-0 p-3">
      {/* Transponder + range */}
      <div className="flex flex-wrap items-center gap-1.5">
        {txs.map((x) => (
          <button
            key={x.number}
            onClick={() => setTx(x.number)}
            className={`rounded-md border px-3 py-1.5 text-sm ${
              x.number === tx ? "border-accent bg-accent/10 text-ink-primary" : "border-line text-ink-secondary hover:border-accent/40"
            }`}
          >
            {x.classLabel || x.number}
          </button>
        ))}
        <div className="ml-auto">
          <DayPicker myDays={myDays} trackDays={trackDays} selected={days ?? []} onChange={setDays} />
        </div>
      </div>

      {/* Sync status */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-surface-1 px-3 py-2 text-xs text-ink-muted">
        {sync ? (
          <span>
            {syncing ? "Syncing from LiveRC… " : "Synced "}
            {sync.oldestMonth ? `back to ${monthLabel(sync.oldestMonth)}` : ""} · {sync.daysScanned}/{sync.daysTotal} practice days ·{" "}
            {sync.sessions} of your runs{sync.detailsPending ? ` · ${sync.detailsPending} still loading laps` : ""}
          </span>
        ) : (
          <span>{syncing ? "Syncing practice history from LiveRC…" : "Not synced yet"}</span>
        )}
        <span className="ml-auto flex gap-3">
          {!syncing && (
            <button className="text-accent" onClick={() => doSync(monthsBack).then(() => loadHistory(tx))}>
              Sync now
            </button>
          )}
          {!syncing && sync && sync.monthsTarget < sync.availableMonths && (
            <button className="text-accent" onClick={() => setMonthsBack((m) => m + 6)}>
              Go back 6 more months
            </button>
          )}
        </span>
      </div>
      {error && <p className="text-sm text-red-300">{error}</p>}

      {!analysis ? (
        <p className="text-sm text-ink-muted">Loading your runs…</p>
      ) : !hist?.sessions.length ? (
        <p className="text-sm text-ink-muted">No practice runs on {t?.classLabel || tx} at this track in the synced history yet.</p>
      ) : analysis.sessions.length === 0 ? (
        <p className="text-sm text-ink-muted">Pick the practice days to analyze from the calendar above.</p>
      ) : (
        <>
          <Headline a={analysis} carLabel={t?.carLabel ?? null} />
          {analysis.insights.length > 0 && <Insights a={analysis} />}
          {analysis.compare && <CompareBlock a={analysis} />}
          <TrendChart ss={analysis.sessions} />
          <ConsistencyChart ss={analysis.sessions} />
          <SetupBlock a={analysis} hist={hist} />
          <DayTable a={analysis} />
          <p className="text-[11px] text-ink-muted">
            Clean-lap average leaves out each run&apos;s first lap and any lap 20%+ slower than that run&apos;s median (crashes, traffic, marshal
            stops).
          </p>
        </>
      )}
    </div>
  );
}

function Headline({ a, carLabel }: { a: Analysis; carLabel: string | null }) {
  const h = a.headline;
  const cells: [string, string][] = [
    ["Runs", String(h.sessions)],
    ["Days", String(h.days)],
    ["Laps", String(h.laps)],
    ["Best lap", f3(h.pb)],
    ["Best 3 consec", f3(h.bestTop3)],
    ["Avg consistency", Number.isFinite(h.consistency) ? `${h.consistency.toFixed(1)}%` : "–"],
  ];
  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-2 text-xs text-ink-muted">
        {carLabel ? `${carLabel} · ` : ""}
        {h.pbDate ? `Best lap set ${fmtDate(h.pbDate)}` : ""}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {cells.map(([k, v]) => (
          <div key={k}>
            <div className="text-[10px] uppercase tracking-wide text-ink-muted">{k}</div>
            <div className={`font-mono text-base ${k === "Best lap" ? "text-accent" : "text-ink-primary"}`}>{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Insights({ a }: { a: Analysis }) {
  const dot = { good: "bg-accent", bad: "bg-warn", neutral: "bg-ink-muted" } as const;
  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Insights</div>
      <ul className="space-y-2">
        {a.insights.map((i) => (
          <li key={i.title} className="flex gap-2.5">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot[i.tone]}`} aria-hidden />
            <div>
              <div className="text-sm text-ink-primary">{i.title}</div>
              <div className="text-xs text-ink-secondary">{i.detail}</div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CompareBlock({ a }: { a: Analysis }) {
  const c = a.compare!;
  const fmt = (v: number, u: string) => (u === "%" ? `${v.toFixed(1)}%` : u === "n" ? v.toFixed(1) : f3(v));
  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">{c.label}</div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wide text-ink-muted">
            <th className="py-1 font-normal" />
            <th className="py-1 font-normal">Recent</th>
            <th className="py-1 font-normal">Before</th>
            <th className="py-1 font-normal">Change</th>
          </tr>
        </thead>
        <tbody>
          {c.rows.map((r) => {
            const d = r.recent - r.prev;
            const better = r.lowerIsBetter ? d < 0 : d > 0;
            const tiny = Math.abs(d) < (r.unit === "%" ? 0.5 : r.unit === "n" ? 0.25 : 0.02);
            return (
              <tr key={r.name} className="border-t border-line/60">
                <td className="py-1.5 text-ink-secondary">{r.name}</td>
                <td className="py-1.5 font-mono text-xs text-ink-primary">{fmt(r.recent, r.unit)}</td>
                <td className="py-1.5 font-mono text-xs text-ink-secondary">{fmt(r.prev, r.unit)}</td>
                <td className={`py-1.5 font-mono text-xs ${tiny ? "text-ink-muted" : better ? "text-accent" : "text-warn"}`}>
                  {tiny ? "≈" : better ? "▲ " : "▼ "}
                  {tiny ? "" : `${d > 0 ? "+" : ""}${r.unit === "%" ? d.toFixed(1) : r.unit === "n" ? d.toFixed(1) : d.toFixed(3)}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-ink-muted">▲ better · ▼ worse</p>
    </div>
  );
}

/** Per-run lap-time trend: best, top-5 average, clean-lap average, and the class best that day. Lower is faster. */
function TrendChart({ ss }: { ss: SessionMetrics[] }) {
  const W = 640;
  const H = 200;
  const P = { l: 44, r: 10, t: 10, b: 26 };
  const series = [
    { key: "cleanAvg", label: "Clean-lap avg", cls: "stroke-ink-secondary", dash: "" },
    { key: "top5", label: "Top 5 avg", cls: "stroke-accent", dash: "" },
    { key: "best", label: "Best lap", cls: "stroke-ink-primary", dash: "" },
    { key: "classBest", label: "Class best that day", cls: "stroke-warn", dash: "4 3" },
  ] as const;
  const vals = ss.flatMap((s) => series.map((x) => s[x.key])).filter(Number.isFinite);
  if (!vals.length) return null;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pad = Math.max(0.05, (hi - lo) * 0.08);
  const y0 = lo - pad;
  const y1 = hi + pad;
  const x = (i: number) => P.l + (ss.length === 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (ss.length - 1));
  const y = (v: number) => P.t + ((v - y0) / (y1 - y0)) * (H - P.t - P.b); // smaller (faster) time = higher on the chart
  const path = (key: (typeof series)[number]["key"]) =>
    ss
      .map((s, i) => [x(i), s[key]] as const)
      .filter(([, v]) => Number.isFinite(v))
      .map(([px, v], i) => `${i ? "L" : "M"}${px.toFixed(1)},${y(v).toFixed(1)}`)
      .join(" ");
  const ticks = Array.from({ length: 4 }, (_, i) => y0 + ((y1 - y0) * i) / 3);
  // Day bands
  const bands: { from: number; to: number; date: string }[] = [];
  ss.forEach((s, i) => {
    const b = bands[bands.length - 1];
    if (b && b.date === s.date) b.to = i;
    else bands.push({ from: i, to: i, date: s.date });
  });

  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
        <span className="font-medium uppercase tracking-wide">Lap times by run</span>
        <span>higher on the chart = faster</span>
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1">
            <svg width="16" height="6" aria-hidden>
              <line x1="0" y1="3" x2="16" y2="3" className={s.cls} strokeWidth="2" strokeDasharray={s.dash} />
            </svg>
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Lap time trend by run">
        {bands.map((b, i) => (
          <g key={b.date}>
            {i % 2 === 1 && (
              <rect x={x(b.from) - 6} y={P.t} width={Math.max(12, x(b.to) - x(b.from) + 12)} height={H - P.t - P.b} className="fill-surface-2" />
            )}
            <text x={(x(b.from) + x(b.to)) / 2} y={H - 8} textAnchor="middle" className="fill-ink-muted" fontSize="10">
              {fmtDate(b.date)}
            </text>
          </g>
        ))}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="stroke-line" strokeWidth="1" />
            <text x={P.l - 6} y={y(v) + 3} textAnchor="end" className="fill-ink-muted" fontSize="10">
              {v.toFixed(2)}
            </text>
          </g>
        ))}
        <g>
          {series.map((s) => (
            <path key={s.key} d={path(s.key)} fill="none" className={s.cls} strokeWidth="2" strokeDasharray={s.dash} strokeLinejoin="round" />
          ))}
          {ss.map((s, i) =>
            Number.isFinite(s.best) ? (
              <circle key={s.id} cx={x(i)} cy={y(s.best)} r="3" className="fill-ink-primary">
                <title>{`${fmtDate(s.date)} ${s.at?.slice(11, 16) ?? ""} · best ${f3(s.best)} · top5 ${f3(s.top5)} · ${s.laps} laps`}</title>
              </circle>
            ) : null,
          )}
        </g>
      </svg>
    </div>
  );
}

function ConsistencyChart({ ss }: { ss: SessionMetrics[] }) {
  const pts = ss.filter((s) => Number.isFinite(s.consistency));
  if (pts.length < 2) return null;
  const lo = Math.max(0, Math.min(...pts.map((s) => s.consistency)) - 5);
  const hi = Math.min(100, Math.max(...pts.map((s) => s.consistency)) + 2);
  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-1 flex justify-between text-[11px] text-ink-muted">
        <span className="font-medium uppercase tracking-wide">Consistency and mistakes by run</span>
        <span>
          {lo.toFixed(0)}–{hi.toFixed(0)}%
        </span>
      </div>
      <div className="flex h-20 items-end gap-px">
        {ss.map((s) => {
          const h = Number.isFinite(s.consistency) ? ((s.consistency - lo) / (hi - lo)) * 100 : 0;
          return (
            <div key={s.id} className="relative flex flex-1 flex-col items-center justify-end" style={{ height: "100%" }}>
              <div
                title={`${fmtDate(s.date)} · ${Number.isFinite(s.consistency) ? s.consistency.toFixed(1) + "%" : "–"} · ${s.mistakes} slow laps`}
                className="w-full rounded-t-sm bg-accent/60"
                style={{ height: `${Math.max(3, h)}%` }}
              />
              {s.mistakes > 0 && <span className="absolute -top-0.5 text-[9px] leading-none text-warn">{s.mistakes}</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-ink-muted">Bars: consistency %. Amber numbers: slow laps (mistakes) in that run.</p>
    </div>
  );
}

function DayTable({ a }: { a: Analysis }) {
  const days = [...a.days].reverse();
  const arrow = (cur: number, prev: number | undefined, lowerIsBetter = true, eps = 0.02) => {
    if (prev === undefined || !Number.isFinite(cur) || !Number.isFinite(prev) || Math.abs(cur - prev) < eps) return null;
    const better = lowerIsBetter ? cur < prev : cur > prev;
    return <span className={better ? "text-accent" : "text-warn"}>{better ? " ▲" : " ▼"}</span>;
  };
  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface-1">
      <div className="px-3 py-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Day by day</div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-line text-left text-[10px] uppercase tracking-wide text-ink-muted">
              <th className="px-3 py-1 font-normal">Day</th>
              <th className="py-1 pr-3 font-normal">Runs</th>
              <th className="py-1 pr-3 font-normal">Laps</th>
              <th className="py-1 pr-3 font-normal">Best</th>
              <th className="py-1 pr-3 font-normal">Top 5</th>
              <th className="py-1 pr-3 font-normal">Clean avg</th>
              <th className="py-1 pr-3 font-normal">Consist.</th>
              <th className="py-1 pr-3 font-normal">Mistakes/run</th>
              <th className="py-1 pr-3 font-normal">Gap to class</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => {
              const p = days[i + 1];
              return (
                <tr key={d.date} className="whitespace-nowrap border-b border-line/60 font-mono text-xs last:border-0">
                  <td className="px-3 py-1.5 font-sans text-sm text-ink-primary">{fmtDate(d.date)}</td>
                  <td className="py-1.5 pr-3 text-ink-secondary">{d.sessions}</td>
                  <td className="py-1.5 pr-3 text-ink-secondary">{d.laps}</td>
                  <td className="py-1.5 pr-3 text-ink-primary">
                    {f3(d.best)}
                    {arrow(d.best, p?.best)}
                  </td>
                  <td className="py-1.5 pr-3 text-ink-secondary">
                    {f3(d.top5)}
                    {arrow(d.top5, p?.top5)}
                  </td>
                  <td className="py-1.5 pr-3 text-ink-secondary">
                    {f3(d.cleanAvg)}
                    {arrow(d.cleanAvg, p?.cleanAvg)}
                  </td>
                  <td className="py-1.5 pr-3 text-ink-secondary">
                    {Number.isFinite(d.consistency) ? `${d.consistency.toFixed(1)}%` : "–"}
                    {arrow(d.consistency, p?.consistency, false, 0.5)}
                  </td>
                  <td className="py-1.5 pr-3 text-ink-secondary">
                    {Number.isFinite(d.mistakesPer) ? d.mistakesPer.toFixed(1) : "–"}
                    {arrow(d.mistakesPer, p?.mistakesPer, true, 0.25)}
                  </td>
                  <td className="py-1.5 pr-3 text-ink-secondary">
                    {Number.isFinite(d.gap) ? `+${d.gap.toFixed(3)}` : "–"}
                    {arrow(d.gap, p?.gap)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-3 pb-2 pt-1 text-[11px] text-ink-muted">▲ better / ▼ worse than the practice day before.</p>
    </div>
  );
}

const sgn = (n: number, digits = 3) => (Number.isFinite(n) ? `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(digits)}` : "–");

/** Which setup changes helped: results per setup version, what changed, and same-day before/after. */
function SetupBlock({
  a,
  hist,
}: {
  a: Analysis;
  hist: { sessions: HistSession[]; setups?: Record<string, SetupRef>; changes?: Record<string, SetupChange[]> };
}) {
  const setupOf = useMemo(() => Object.fromEntries(hist.sessions.map((x) => [x.id, x.setupId ?? null])), [hist]);
  const { stats, sameDay } = useMemo(() => bySetup(a.sessions, setupOf), [a, setupOf]);
  const refs = hist.setups ?? {};
  const name = (id: string) => (refs[id] ? `v${refs[id].versionNo}` : "?");
  const changesBetween = (x: string, y: string) => hist.changes?.[`${x}>${y}`];

  return (
    <section className="rounded-md border border-line bg-surface-1 p-3">
      <h3 className="mb-1 text-sm font-medium text-ink-primary">Setup changes</h3>
      {stats.length === 0 ? (
        <p className="text-xs text-ink-muted">
          Attach setup versions to your runs on the Dashboard (the Setup column beside each session) to see which changes helped.
        </p>
      ) : (
        <>
          <p className="mb-2 text-xs text-ink-muted">
            Gap to class best compares fairly across days; same-day changes below are the cleanest test since grip didn&apos;t change.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wide text-ink-muted">
                  <th className="py-1 font-normal">Setup</th>
                  <th className="py-1 font-normal">Runs</th>
                  <th className="py-1 font-normal">Best</th>
                  <th className="py-1 font-normal">Top 5</th>
                  <th className="py-1 font-normal">Clean avg</th>
                  <th className="py-1 font-normal">Cons.</th>
                  <th className="py-1 font-normal">Gap to best</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((st, i) => {
                  const prev = stats[i - 1];
                  const ch = prev ? changesBetween(prev.setupId, st.setupId) : undefined;
                  const d = prev ? st.gap - prev.gap : NaN;
                  return [
                    <tr key={st.setupId} className="border-t border-line/60 font-mono">
                      <td className="py-1.5 pr-2 font-sans">
                        <span className="text-accent">{name(st.setupId)}</span>{" "}
                        <span className="text-ink-secondary">{refs[st.setupId]?.name ?? ""}</span>
                      </td>
                      <td className="py-1.5 text-ink-secondary">{st.sessions}</td>
                      <td className="py-1.5 text-ink-primary">{f3(st.best)}</td>
                      <td className="py-1.5 text-ink-primary">{f3(st.top5)}</td>
                      <td className="py-1.5 text-ink-secondary">{f3(st.cleanAvg)}</td>
                      <td className="py-1.5 text-ink-secondary">{Number.isFinite(st.consistency) ? `${st.consistency.toFixed(1)}%` : "–"}</td>
                      <td className="py-1.5 text-ink-primary">
                        {Number.isFinite(st.gap) ? `+${st.gap.toFixed(3)}` : "–"}
                        {prev && Number.isFinite(d) && (
                          <span className={`ml-1.5 ${d < 0 ? "text-accent" : d > 0 ? "text-warn" : "text-ink-muted"}`}>{sgn(d)}</span>
                        )}
                      </td>
                    </tr>,
                    prev && (
                      <tr key={`${st.setupId}-ch`}>
                        <td colSpan={7} className="pb-2 text-[11px] text-ink-muted">
                          {ch === undefined ? (
                            <>Ran {name(prev.setupId)} again later.</>
                          ) : ch.length === 0 ? (
                            <>No values changed from {name(prev.setupId)}.</>
                          ) : (
                            <>
                              Changed from {name(prev.setupId)}:{" "}
                              {ch.slice(0, 8).map((c, k) => (
                                <span key={k} className="mr-2 inline-block">
                                  <span className="text-ink-secondary">{c.label}</span> {c.from} → <span className="text-ink-primary">{c.to}</span>
                                </span>
                              ))}
                              {ch.length > 8 && <span>+{ch.length - 8} more</span>}
                            </>
                          )}
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>
          {sameDay.length > 0 && (
            <div className="mt-3 border-t border-line pt-2">
              <div className="mb-1 text-[11px] uppercase tracking-wide text-ink-muted">Same-day changes</div>
              <ul className="space-y-1.5 text-xs">
                {sameDay.map((c, k) => {
                  const dt = c.after.top5 - c.before.top5;
                  const dc = c.after.consistency - c.before.consistency;
                  return (
                    <li key={k} className="text-ink-secondary">
                      <span className="text-ink-muted">{fmtDate(c.date)}</span> · {name(c.from)} → <span className="text-accent">{name(c.to)}</span>: top-5{" "}
                      <span className="font-mono">
                        {f3(c.before.top5)} → {f3(c.after.top5)}
                      </span>{" "}
                      <span className={`font-mono ${dt < 0 ? "text-accent" : dt > 0 ? "text-warn" : ""}`}>({sgn(dt)}s)</span>, consistency{" "}
                      <span className={`font-mono ${dc > 0 ? "text-accent" : dc < 0 ? "text-warn" : ""}`}>{sgn(dc, 1)}%</span>
                      <span className="text-ink-muted">
                        {" "}
                        · {c.before.n} run{c.before.n === 1 ? "" : "s"} before, {c.after.n} after
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
