"use client";

import Link from "next/link";
import { CarPicker, type ModelChoice } from "./CarPicker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LeaderRow } from "@/app/api/racer/practice/route";
import { PracticeAnalysis } from "./PracticeAnalysis";
import { SetupDraft } from "./SetupDraft";
import { PrepPanel } from "./PrepPanel";
import { FeedbackPanel } from "./FeedbackPanel";
import { SaveToLogbook } from "./SaveToLogbook";
import { lapSeconds } from "@/lib/lapTime";
import type { PracticeDate, PracticeDetail, PracticeMonth, PracticeSession } from "@/lib/liverc";
import type { SessionSetup, SetupRef } from "@/lib/practicePinTypes";

export type Tx = { number: string; classLabel: string | null; carId: string | null; carLabel: string | null };
type DayData = {
  date: string;
  total: number;
  sessions: PracticeSession[];
  leaderboards: { className: string; rows: LeaderRow[] }[];
  setupOf: Record<string, SessionSetup>;
  setups: Record<string, SetupRef>;
  versions: Record<string, SetupRef[]>;
  prepped?: string[];
  feedback?: Record<string, number | null>;
  cars?: Record<string, { id: string; label: string | null } | null>; // the car each chip was in that day
  fetchedAt: string;
};

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const best = (xs: (string | null)[]) =>
  xs.reduce<string | null>((b, x) => (x && (b === null || lapSeconds(x) < lapSeconds(b)) ? x : b), null);

/**
 * Open practice: pick a practice day at the selected track and see your sessions,
 * found by your transponders. Right side: live timing, a session's laps, and a
 * best-lap leaderboard for the classes you ran that day.
 */
export function PracticeDashboard({ trackSlug, txs: allTxs, models }: { trackSlug: string; txs: Tx[]; models: ModelChoice[] }) {
  const [month, setMonth] = useState<string | null>(null);
  const [months, setMonths] = useState<PracticeMonth[]>([]);
  const [dates, setDates] = useState<PracticeDate[] | null>(null);
  // Selected practice days (one, or several with "Multiple days"); each day's data loads on its own
  const [picked, setPicked] = useState<string[]>([]);
  const [multi, setMulti] = useState(false);
  const [loaded, setLoaded] = useState<Record<string, DayData>>({});
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<"live" | "laps" | "board" | "analysis" | "setup" | "prep" | "feedback">("live");
  const [feedbackFor, setFeedbackFor] = useState<PracticeSession | null>(null);
  const [prepFor, setPrepFor] = useState<PracticeSession | null>(null);
  const [draft, setDraft] = useState<{ session: PracticeSession; carId: string } | null>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const today = localToday();

  // Practice days for the month (latest month by default)
  useEffect(() => {
    const ac = new AbortController();
    setDates(null);
    fetch(`/api/liverc/practice-dates?track=${trackSlug}${month ? `&month=${month}` : ""}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return setError(d.error);
        setMonths(d.months);
        setDates(d.dates);
        if (!month) setMonth(d.month);
        setPicked((cur) => {
          if (cur.length) return cur;
          const first = (d.dates.find((x: PracticeDate) => x.date === today) ?? d.dates[0])?.date;
          return first ? [first] : [];
        });
      })
      .catch(() => {});
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackSlug, month]);

  const fetchDay = useCallback(
    async (d: string) => {
      try {
        const r = await fetch(`/api/racer/practice?date=${d}${d === today ? "&today=1" : ""}`, { cache: "no-store" });
        const j = await r.json();
        if (j.error) setError(j.error);
        else {
          setError(null);
          setLoaded((m) => ({ ...m, [d]: j }));
        }
      } catch {
        setError("Couldn't reach the app. Check your connection.");
      }
    },
    [today],
  );
  const pickedKey = picked.join(",");
  // Reload every picked day (after a change that could touch any of them)
  const loadDay = useCallback(async () => {
    await Promise.all(picked.map(fetchDay));
  }, [pickedKey, fetchDay]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    for (const d of picked) if (!loaded[d]) fetchDay(d);
    if (!picked.includes(today)) return;
    const t = setInterval(() => fetchDay(today), 30_000); // today's practice keeps coming in
    return () => clearInterval(t);
  }, [pickedKey, today, fetchDay]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickDay = (d: string) => {
    setSel(null);
    if (!multi) return setPicked([d]);
    setPicked((cur) => (cur.includes(d) ? (cur.length > 1 ? cur.filter((x) => x !== d) : cur) : [...cur, d].sort()));
  };
  const days = picked.map((d) => loaded[d]).filter((d): d is DayData => !!d);
  const allLoaded = days.length === picked.length;
  const date = picked[picked.length - 1] ?? null; // the latest picked day
  const day = date ? (loaded[date] ?? null) : null;
  const dayOf = (sessionId: string) => days.find((d) => d.sessions.some((x) => x.id === sessionId)) ?? day;

  // Each chip with the car it was in on the day shown
  const txs = useMemo(
    () =>
      allTxs.map((t) =>
        day?.cars && t.number in day.cars ? { ...t, carId: day.cars[t.number]?.id ?? null, carLabel: day.cars[t.number]?.label ?? null } : t,
      ),
    [allTxs, day],
  );
  const selected = days.flatMap((d) => d.sessions).find((s) => s.id === sel) ?? null;
  const myTx = useMemo(() => new Set(txs.map((t) => t.number)), [txs]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(340px,420px)_1fr]">
      <div className="space-y-3">
        {/* Day picker */}
        <div className="rounded-md border border-line bg-surface-1 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-ink-primary">{multi ? "Practice days" : "Practice day"}</span>
            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={multi}
                onChange={(e) => {
                  setMulti(e.target.checked);
                  if (!e.target.checked) setPicked((cur) => cur.slice(-1));
                }}
                className="accent-[rgb(var(--accent))]"
              />
              Multiple days
            </label>
            {months.length > 0 && (
              <select
                aria-label="Month"
                value={month ?? ""}
                onChange={(e) => {
                  setMonth(e.target.value);
                }}
                className="rounded-md border border-line bg-surface-2 px-2 py-1 text-sm text-ink-primary outline-none focus:border-accent"
              >
                {months.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          {!dates && !error && <p className="text-xs text-ink-muted">Loading practice days…</p>}
          {dates && dates.length === 0 && <p className="text-xs text-ink-muted">No practice this month.</p>}
          {dates && dates.length > 0 && (
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {dates.map((d) => (
                <button
                  key={d.date}
                  onClick={() => pickDay(d.date)}
                  aria-pressed={picked.includes(d.date)}
                  className={`rounded-md border px-2.5 py-1 text-left text-xs transition-colors ${
                    picked.includes(d.date) ? "border-accent bg-accent/10 text-ink-primary" : "border-line text-ink-secondary hover:border-accent/40"
                  }`}
                >
                  {d.label.replace(/,\s*\d{4}$/, "")}
                  {d.date === today && <span className="ml-1 text-accent">today</span>}
                  <span className="ml-1 text-ink-muted">· {d.sessions}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <div className="rounded-md border border-red-900/60 bg-red-950/30 p-3 text-sm text-red-300">{error}</div>}
        {picked.length > 0 && !allLoaded && !error && <p className="text-sm text-ink-muted">Loading sessions…</p>}

        {days.length > 1 && (
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>
              {days.length} days · {days.reduce((a, d) => a + d.sessions.length, 0)} of your sessions
            </span>
            <span className="flex gap-3">
              <button
                onClick={async () => {
                  // Join these days in the insights panel above
                  await fetch("/api/racer/insights", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days: picked }) });
                  window.dispatchEvent(new Event("insights-reload"));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="text-accent hover:underline"
                title="Show these days in the insights panel"
              >
                Join in insights ↑
              </button>
              <button onClick={loadDay} className="hover:text-accent">
                Refresh ↻
              </button>
            </span>
          </div>
        )}
        {days.map((day) => (
          <div key={day.date} className="space-y-3">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>
                {days.length > 1 && (
                  <span className="mr-1.5 font-medium text-ink-primary">
                    {new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                  </span>
                )}
                {day.sessions.length} of your sessions · {day.total} at the track
              </span>
              {days.length === 1 && (
                <button onClick={loadDay} className="hover:text-accent">
                  Refresh ↻
                </button>
              )}
            </div>
            {txs.map((t) => (
              <TxPractice
                key={t.number}
                t={days.length > 1 && day.cars && t.number in day.cars ? { ...t, carId: day.cars[t.number]?.id ?? null, carLabel: day.cars[t.number]?.label ?? null } : t}
                sessions={day.sessions.filter((s) => s.transponder === t.number)}
                classBest={day.leaderboards}
                date={day.date}
                setupOf={day.setupOf ?? {}}
                setups={day.setups ?? {}}
                versions={day.versions?.[(day.cars?.[t.number]?.id ?? t.carId) ?? ""] ?? []}
                models={models}
                onSetupChanged={loadDay}
                prepped={day.prepped ?? []}
                feedback={day.feedback ?? {}}
                onFeedback={(session) => {
                  setFeedbackFor(session);
                  setTab("feedback");
                  if (window.innerWidth < 1024) setTimeout(() => rightRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
                }}
                onPrep={(session) => {
                  setPrepFor(session);
                  setTab("prep");
                  if (window.innerWidth < 1024) setTimeout(() => rightRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
                }}
                onNewVersion={(session) => {
                  if (!t.carId) return;
                  setDraft({ session, carId: t.carId });
                  setTab("setup");
                  // On phones the right side sits below the list
                  if (window.innerWidth < 1024) setTimeout(() => rightRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
                }}
                selected={sel}
                onSelect={(id) => {
                  setSel(id);
                  setTab("laps");
                }}
              />
            ))}
            {day.sessions.length > 0 && <SaveToLogbook kind="practice" date={day.date} />}
          </div>
        ))}
      </div>

      {/* Right side */}
      <div ref={rightRef} className="flex min-h-[70vh] flex-col overflow-hidden rounded-md border border-line bg-surface-1 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
        <div className="flex flex-wrap items-center gap-1 border-b border-line p-1">
          {(
            [
              ["live", "Live timing"],
              ["laps", "Session laps"],
              ["board", "Day leaderboard"],
              ["analysis", "Analysis"],
              ...(draft ? ([["setup", "New setup"]] as const) : []),
              ...(prepFor ? ([["prep", "Prep"]] as const) : []),
              ...(feedbackFor ? ([["feedback", "Feedback"]] as const) : []),
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`rounded px-3 py-1 text-sm ${tab === k ? "bg-surface-2 text-ink-primary" : "text-ink-secondary hover:text-ink-primary"}`}
            >
              {label}
            </button>
          ))}
          <a
            href={
              tab === "live"
                ? `https://${trackSlug}.liverc.com/live/scoring/`
                : selected && tab === "laps"
                  ? `https://${trackSlug}.liverc.com/practice/?p=view_session&id=${selected.id}`
                  : `https://${trackSlug}.liverc.com/practice/${date ? `?p=session_list&d=${date}` : ""}`
            }
            target="_blank"
            rel="noreferrer"
            className="ml-auto px-3 py-1 text-sm text-ink-muted hover:text-accent"
          >
            Open LiveRC ↗
          </a>
        </div>
        {tab === "live" ? (
          <iframe title="LiveRC live timing" src={`https://${trackSlug}.liverc.com/live/scoring/`} className="w-full flex-1 bg-white" />
        ) : tab === "feedback" && feedbackFor && dayOf(feedbackFor.id) ? (
          <FeedbackPanel
            key={feedbackFor.id}
            session={feedbackFor}
            date={dayOf(feedbackFor.id)!.date}
            onSaved={async () => {
              await loadDay();
              setFeedbackFor(null);
              setTab("laps");
            }}
            onCancel={() => {
              setFeedbackFor(null);
              setTab("laps");
            }}
          />
        ) : tab === "prep" && prepFor && dayOf(prepFor.id) ? (
          <PrepPanel
            key={prepFor.id}
            session={prepFor}
            date={dayOf(prepFor.id)!.date}
            onSaved={async () => {
              await loadDay();
              setPrepFor(null);
              setTab("laps");
            }}
            onCancel={() => {
              setPrepFor(null);
              setTab("laps");
            }}
          />
        ) : tab === "setup" && draft && dayOf(draft.session.id) ? (
          <SetupDraft
            key={draft.session.id}
            carId={draft.carId}
            session={draft.session}
            date={dayOf(draft.session.id)!.date}
            baseSetupId={dayOf(draft.session.id)!.setupOf?.[draft.session.id]?.setupId ?? null}
            versions={dayOf(draft.session.id)!.versions?.[draft.carId] ?? []}
            onSaved={async () => {
              await loadDay();
              setDraft(null);
              setTab("laps");
            }}
            onCancel={() => {
              setDraft(null);
              setTab("laps");
            }}
          />
        ) : tab === "analysis" ? (
          <PracticeAnalysis txs={txs} />
        ) : tab === "laps" ? (
          <SessionLaps trackSlug={trackSlug} session={selected} />
        ) : (
          <div className="flex-1 overflow-y-auto">
            {days.map((d) => (
              <div key={d.date}>
                {days.length > 1 && (
                  <p className="px-4 pt-3 text-xs font-medium text-ink-primary">
                    {new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                  </p>
                )}
                <Leaderboards boards={d.leaderboards ?? []} myTx={myTx} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TxPractice({
  t,
  sessions,
  classBest,
  date,
  setupOf,
  setups,
  versions,
  models,
  onSetupChanged,
  onNewVersion,
  prepped,
  onPrep,
  feedback,
  onFeedback,
  selected,
  onSelect,
}: {
  t: Tx;
  sessions: PracticeSession[];
  classBest: { className: string; rows: LeaderRow[] }[];
  date: string;
  setupOf: Record<string, SessionSetup>;
  setups: Record<string, SetupRef>;
  versions: SetupRef[];
  models: ModelChoice[];
  onSetupChanged: () => Promise<void> | void;
  onNewVersion: (s: PracticeSession) => void;
  prepped: string[];
  onPrep: (s: PracticeSession) => void;
  feedback: Record<string, number | null>;
  onFeedback: (s: PracticeSession) => void;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [picking, setPicking] = useState<string | null>(null);
  const myBest = best(sessions.map((s) => s.fast));
  const bestAvg = best(sessions.map((s) => s.avg));
  const laps = sessions.reduce((n, s) => n + s.laps, 0);
  const cls = sessions[0]?.className;
  const board = classBest.find((b) => b.className === cls);
  const rank = board ? board.rows.findIndex((r) => r.transponder === t.number) + 1 : 0;
  const top = board?.rows[0];

  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-ink-primary">{t.classLabel || cls || "Transponder"}</div>
          <div className="truncate text-xs text-ink-muted">
            <span className="font-mono">{t.number}</span>
            {cls && t.classLabel && cls !== t.classLabel ? ` · ${cls}` : ""}
          </div>
          <div className="mt-1">
            <CarPicker number={t.number} carId={t.carId} date={date} models={models} onChanged={onSetupChanged} />
          </div>
        </div>
        {t.carId && (
          <Link href={`/garage/${t.carId}`} className="shrink-0 text-xs text-accent">
            Setup ›
          </Link>
        )}
      </div>

      {sessions.length === 0 ? (
        <p className="text-xs text-ink-muted">No sessions on this transponder that day.</p>
      ) : (
        <>
          <div className="mb-2 grid grid-cols-4 gap-2 rounded bg-surface-2 p-2 text-center">
            <Stat label="Best lap" value={myBest} accent />
            <Stat label="Best avg" value={bestAvg} />
            <Stat label="Laps" value={String(laps)} />
            <Stat label="Class rank" value={rank ? `${rank}/${board!.rows.length}` : "–"} />
          </div>
          {top && top.transponder !== t.number && top.fast && myBest && (
            <p className="mb-2 text-xs text-ink-muted">
              Class best today: <span className="font-mono text-ink-secondary">{top.fast}</span> ({top.driver}),{" "}
              <span className="font-mono text-warn">+{(lapSeconds(myBest) - lapSeconds(top.fast)).toFixed(3)}</span>
            </p>
          )}
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wide text-ink-muted">
                <th className="py-1 font-normal">Time</th>
                <th className="py-1 font-normal">Laps / length</th>
                <th className="py-1 font-normal">Fast</th>
                <th className="py-1 font-normal">Avg</th>
                <th className="py-1 text-right font-normal">Setup</th>
                <th className="py-1 pl-1.5 text-right font-normal">Prep</th>
                <th className="py-1 pl-1.5 text-right font-normal">Feedback</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => [
                <tr
                  key={s.id}
                  onClick={() => onSelect(s.id)}
                  className={`cursor-pointer border-t border-line/60 hover:bg-surface-2 ${s.id === selected ? "bg-accent/10" : ""}`}
                >
                  <td className="py-1.5 text-ink-secondary">{s.timeLabel.replace(/:\d{2}([ap]m)$/, "$1")}</td>
                  <td className="py-1.5 font-mono text-xs text-ink-secondary">
                    {s.laps}
                    {s.length ? ` / ${s.length}` : ""}
                  </td>
                  <td className={`py-1.5 font-mono text-xs ${s.fast === myBest ? "text-accent" : "text-ink-primary"}`}>{s.fast ?? "–"}</td>
                  <td className="py-1.5 font-mono text-xs text-ink-secondary">{s.avg ?? "–"}</td>
                  <td className="py-1.5 text-right">
                    <SetupChip
                      info={setupOf[s.id]}
                      setup={setupOf[s.id]?.setupId ? setups[setupOf[s.id].setupId!] : undefined}
                      open={picking === s.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPicking((p) => (p === s.id ? null : s.id));
                      }}
                    />
                  </td>
                  <td className="py-1.5 pl-1.5 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPrep(s);
                      }}
                      title={prepped.includes(s.id) ? "Tire prep saved: tap to view or change" : "Add tire prep for this run"}
                      className={`whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[11px] ${
                        prepped.includes(s.id) ? "bg-warn/80 font-semibold text-on-color" : "border border-dashed border-line text-ink-muted hover:border-accent/50 hover:text-accent"
                      }`}
                    >
                      {prepped.includes(s.id) ? "prep" : "+ prep"}
                    </button>
                  </td>
                  <td className="py-1.5 pl-1.5 text-right">
                    <FeedbackChip
                      has={s.id in feedback}
                      rating={feedback[s.id] ?? null}
                      onClick={(e) => {
                        e.stopPropagation();
                        onFeedback(s);
                      }}
                    />
                  </td>
                </tr>,
                picking === s.id && (
                  <tr key={`${s.id}-pick`}>
                    <td colSpan={7} className="pb-2">
                      <SetupPicker
                        t={t}
                        session={s}
                        date={date}
                        info={setupOf[s.id]}
                        setups={setups}
                        versions={versions}
                        onDone={async () => {
                          await onSetupChanged();
                          setPicking(null);
                        }}
                        onCancel={() => setPicking(null)}
                        onNewVersion={() => {
                          setPicking(null);
                          onNewVersion(s);
                        }}
                      />
                    </td>
                  </tr>
                ),
              ])}
            </tbody>
          </table>
          <p className="mt-1 text-[11px] text-ink-muted">
            Tap a session to see its laps, its setup to attach a version, prep to log tire prep, or feedback to note how it felt. Sessions keep the last attached setup until you change it.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string | null; accent?: boolean }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={`font-mono text-sm ${accent ? "text-accent" : "text-ink-primary"}`}>{value ?? "–"}</div>
    </div>
  );
}

function SessionLaps({ trackSlug, session }: { trackSlug: string; session: PracticeSession | null }) {
  const [d, setD] = useState<PracticeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setD(null);
    setError(null);
    if (!session) return;
    const ac = new AbortController();
    fetch(`/api/liverc/practice-session?track=${trackSlug}&id=${session.id}`, { signal: ac.signal })
      .then((r) => r.json())
      .then((x) => (x.error ? setError(x.error) : setD(x)))
      .catch(() => {});
    return () => ac.abort();
  }, [session, trackSlug]);

  if (!session) return <p className="p-4 text-sm text-ink-muted">Pick one of your sessions on the left to see its laps.</p>;
  if (error) return <p className="p-4 text-sm text-red-300">{error}</p>;
  if (!d) return <p className="p-4 text-sm text-ink-muted">Loading laps…</p>;

  const secs = d.lapList.map((l) => lapSeconds(l.time));
  const valid = d.lapList.filter((l) => !l.invalid).map((l) => lapSeconds(l.time)).sort((a, b) => a - b);
  const lo = valid[0] ?? 0;
  const median = valid[Math.floor(valid.length / 2)] ?? lo;
  const hi = Math.max(lo + 0.5, median * 1.35);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-surface-0 p-3">
      <div className="mb-3 text-sm text-ink-primary">
        {session.className} <span className="text-ink-muted">· {d.start ?? session.timeLabel}{d.end ? ` – ${d.end}` : ""}</span>
      </div>
      <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {(
          [
            ["Laps", d.laps != null ? String(d.laps) : null],
            ["Length", d.length],
            ["Fastest", d.fastest],
            ["Top 3 consec", d.top3],
            ["Consistency", d.consistency],
            ["Avg", d.avg],
            ["Top 5 avg", d.top5],
            ["Top 10 avg", d.top10],
            ["Top 15 avg", d.top15],
            ["Std dev", d.stdDev],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded border border-line bg-surface-1 px-2 py-1.5">
            <div className="text-[10px] uppercase tracking-wide text-ink-muted">{k}</div>
            <div className={`font-mono text-sm ${k === "Fastest" ? "text-accent" : "text-ink-primary"}`}>{v ?? "–"}</div>
          </div>
        ))}
      </div>

      {/* Lap chart: shorter bar = faster lap */}
      {d.lapList.length > 0 && (
        <div className="mb-3 rounded border border-line bg-surface-1 p-2">
          <div className="mb-1 flex justify-between text-[10px] uppercase tracking-wide text-ink-muted">
            <span>Lap times</span>
            <span>
              {lo.toFixed(2)}s – {hi.toFixed(2)}s{d.validRange ? ` · valid ${d.validRange}` : ""}
            </span>
          </div>
          <div className="flex h-32 items-end gap-px" role="img" aria-label="Lap time chart">
            {d.lapList.map((l, i) => {
              const s = secs[i];
              const h = Math.max(4, Math.min(100, ((Math.min(s, hi) - lo * 0.9) / (hi - lo * 0.9)) * 100));
              return (
                <div
                  key={l.n}
                  title={`Lap ${l.n}: ${l.time}${l.invalid ? " (invalid)" : ""}`}
                  className={`flex-1 rounded-t-sm ${l.fast ? "bg-accent" : l.invalid || s > hi ? "bg-ink-muted/40" : "bg-ink-secondary/60"}`}
                  style={{ height: `${h}%` }}
                />
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 font-mono text-xs sm:grid-cols-4">
        {d.lapList.map((l) => (
          <div key={l.n} className={`flex justify-between ${l.fast ? "text-accent" : l.invalid ? "text-ink-muted line-through" : "text-ink-secondary"}`}>
            <span className="text-ink-muted">L{l.n}</span>
            <span>{l.time}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Leaderboards({ boards, myTx }: { boards: { className: string; rows: LeaderRow[] }[]; myTx: Set<string> }) {
  if (!boards.length) return <p className="p-4 text-sm text-ink-muted">Your classes that day will show here once you have sessions.</p>;
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-surface-0 p-3">
      {boards.map((b) => (
        <div key={b.className} className="overflow-hidden rounded-md border border-line bg-surface-1">
          <div className="px-3 py-2 text-sm font-medium text-ink-primary">
            {b.className} <span className="text-xs font-normal text-ink-muted">· best lap of the day</span>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-line text-left text-[11px] uppercase tracking-wide text-ink-muted">
                <th className="w-10 px-3 py-1 font-normal">#</th>
                <th className="py-1 font-normal">Driver</th>
                <th className="py-1 font-normal">Best lap</th>
                <th className="py-1 font-normal">Sessions</th>
                <th className="py-1 pr-3 font-normal">Laps</th>
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => {
                const me = myTx.has(r.transponder);
                return (
                  <tr key={`${r.transponder}-${r.driver}`} className={`border-b border-line/60 last:border-0 ${me ? "bg-accent/15" : ""}`}>
                    <td className="px-3 py-1.5 text-ink-muted">{i + 1}</td>
                    <td className={`py-1.5 ${me ? "font-medium text-accent" : "text-ink-primary"}`}>{r.driver}</td>
                    <td className="py-1.5 font-mono text-xs text-ink-primary">{r.fast ?? "–"}</td>
                    <td className="py-1.5 text-ink-secondary">{r.sessions}</td>
                    <td className="py-1.5 pr-3 text-ink-secondary">{r.laps}</td>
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

export function SetupChip({
  info,
  setup,
  open,
  onClick,
}: {
  info: SessionSetup | undefined;
  setup: SetupRef | undefined;
  open: boolean;
  onClick: (e: React.MouseEvent) => void;
}) {
  const base = "whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[11px] transition-colors";
  if (!setup)
    return (
      <button onClick={onClick} className={`${base} border border-dashed border-line text-ink-muted hover:border-accent/50 hover:text-accent ${open ? "border-accent text-accent" : ""}`}>
        + setup
      </button>
    );
  const title = `v${setup.versionNo} · ${setup.name}${info?.pinned ? (info.changed ? " (changed here)" : " (attached)") : " (carried over)"}`;
  return (
    <button
      onClick={onClick}
      title={title}
      className={`${base} ${
        info?.pinned
          ? info.changed
            ? "bg-accent font-semibold text-on-accent"
            : "border border-accent/60 text-accent"
          : "text-ink-muted hover:text-ink-secondary"
      } ${open ? "ring-1 ring-accent" : ""}`}
    >
      v{setup.versionNo}
      {!info?.pinned && " ↓"}
    </button>
  );
}

export function SetupPicker({
  t,
  session,
  date,
  info,
  setups,
  versions,
  onDone,
  onCancel,
  onNewVersion,
}: {
  onNewVersion: () => void;
  t: Tx;
  session: PracticeSession;
  date: string;
  info: SessionSetup | undefined;
  setups: Record<string, SetupRef>;
  versions: SetupRef[];
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const time = session.timeLabel.replace(/:\d{2}([ap]m)$/, "$1");
  const [choice, setChoice] = useState<string>(info?.pinned ? info.setupId ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const carried = !info?.pinned && info?.setupId ? setups[info.setupId] : null;

  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/racer/practice/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session, date, ...body }) });
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!t.carId)
    return (
      <div className="rounded-md border border-line bg-surface-2 p-2.5 text-xs text-ink-secondary">
        Link a car to transponder {t.number} in <Link href="/settings" className="text-accent">Settings</Link> to attach its setup versions.
      </div>
    );

  const field = "w-full rounded-md border border-line bg-surface-0 px-2 py-1.5 text-sm text-ink-primary outline-none focus:border-accent";
  return (
    <div className="space-y-2.5 rounded-md border border-accent/40 bg-surface-2 p-2.5 text-sm" onClick={(e) => e.stopPropagation()}>
      <div className="text-xs text-ink-secondary">
        Setup for the <span className="text-ink-primary">{time}</span> run
      </div>
      <div className="flex gap-2">
        <select aria-label="Setup version" className={field} value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">{carried ? `No change (carry over v${carried.versionNo})` : "No setup attached"}</option>
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              v{v.versionNo} · {v.name}
            </option>
          ))}
        </select>
        <button
          disabled={busy}
          onClick={() => send({ setupId: choice || null })}
          className="shrink-0 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent disabled:opacity-40"
        >
          Save
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
        <span className="flex-1 text-xs text-ink-secondary">Changed something on the car for this run?</span>
        <button onClick={onNewVersion} className="shrink-0 rounded-md border border-accent/60 px-3 py-1.5 text-sm text-accent">
          + New version…
        </button>
      </div>
      {error && <p className="text-xs text-red-300">{error}</p>}
      <button onClick={onCancel} className="text-xs text-ink-muted hover:text-ink-secondary">
        Close
      </button>
    </div>
  );
}

export function FeedbackChip({ has, rating, onClick }: { has: boolean; rating: number | null; onClick: (e: React.MouseEvent) => void }) {
  const base = "whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[11px]";
  if (!has)
    return (
      <button onClick={onClick} title="Note how this run felt" className={`${base} border border-dashed border-line text-ink-muted hover:border-accent/50 hover:text-accent`}>
        + add
      </button>
    );
  const color = rating === null ? "bg-ink-muted" : rating <= 3 ? "bg-red-400/80" : rating <= 6 ? "bg-warn/80" : rating <= 8 ? "bg-accent/80" : "bg-emerald-400/90";
  return (
    <button onClick={onClick} title={rating === null ? "Feedback saved (not rated)" : `Rated ${rating}/10`} className={`${base} ${color} min-w-[2.25rem] font-semibold text-on-color`}>
      {rating === null ? "✓" : `${rating}/10`}
    </button>
  );
}

export function PrepChip({ has, onClick }: { has: boolean; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button
      onClick={onClick}
      title={has ? "Tire prep saved: tap to view or change" : "Add tire prep"}
      className={`whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[11px] ${
        has ? "bg-warn/80 font-semibold text-on-color" : "border border-dashed border-line text-ink-muted hover:border-accent/50 hover:text-accent"
      }`}
    >
      {has ? "prep" : "+ prep"}
    </button>
  );
}
