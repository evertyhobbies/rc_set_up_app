"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CarPicker, type ModelChoice } from "./CarPicker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chime, notify } from "@/lib/alerts";
import { estimateStarts, type MyRace, type Schedule } from "@/lib/raceSchedule";
import { HeatInfo } from "./HeatInfo";
import { SaveToLogbook } from "./SaveToLogbook";
import { raceRun, sheetRanks, shortRound } from "@/lib/raceRuns";
import { FeedbackChip, PrepChip, SetupChip, SetupPicker } from "./PracticeDashboard";
import { SetupDraft } from "./SetupDraft";
import { PrepPanel } from "./PrepPanel";
import { FeedbackPanel } from "./FeedbackPanel";
import type { RunSession, SessionSetup, SetupRef } from "@/lib/practicePinTypes";
import { LiveScoring } from "./LiveScoring";
import { Standings } from "./Standings";

type Tx = {
  number: string;
  classLabel: string | null;
  carId: string | null;
  carLabel: string | null;
};
type RaceNotes = {
  setupOf: Record<string, SessionSetup>;
  setups: Record<string, SetupRef>;
  versions: Record<string, SetupRef[]>;
  prepped: string[];
  feedback: Record<string, number | null>;
};
type Timers = {
  turnaroundSec: number;
  alertMin: number;
  tireSauceMin: number | null;
};

const POLL_MS = 30_000;

function clock(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`
    : `${m}:${String(r).padStart(2, "0")}`;
}
const len = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const timeOfDay = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function useFired(eventId: string) {
  const key = `racer-fired:${eventId}`;
  const ref = useRef<Set<string> | null>(null);
  if (ref.current === null) {
    let saved: string[] = [];
    try {
      saved =
        typeof window === "undefined"
          ? []
          : JSON.parse(window.localStorage.getItem(key) ?? "[]");
    } catch {
      /* storage unavailable */
    }
    ref.current = new Set(saved);
  }
  const fire = useCallback(
    (id: string) => {
      const set = ref.current!;
      if (set.has(id)) return false;
      set.add(id);
      try {
        window.localStorage.setItem(key, JSON.stringify([...set].slice(-200)));
      } catch {
        /* storage unavailable */
      }
      return true;
    },
    [key],
  );
  return fire;
}

export function RaceDashboard({
  trackSlug,
  eventId,
  txs,
  timers,
  models,
  eventDate,
}: {
  trackSlug: string;
  eventId: string;
  txs: Tx[];
  timers: Timers;
  models: ModelChoice[];
  eventDate: string | null;
}) {
  const router = useRouter();
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [feed, setFeed] = useState<"scoring" | "live" | "heats" | "results" | "setup" | "prep" | "feedback">("scoring");
  const [notes, setNotes] = useState<RaceNotes | null>(null);
  const [panel, setPanel] = useState<{ kind: "setup" | "prep" | "feedback"; run: RunSession; t: Tx } | null>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  // Runs are dated on the event's day (the car a chip is in is looked up for that day)
  const today = eventDate ?? new Date().toLocaleDateString("en-CA");
  const fire = useFired(eventId);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/racer/schedule", { cache: "no-store" });
      const d = await r.json();
      if (d.error) setError(d.error);
      else {
        setError(null);
        setData(d);
      }
    } catch {
      setError("Couldn't reach the app. Check your connection.");
    }
  }, []);

  useEffect(() => {
    load();
    const p = setInterval(load, POLL_MS);
    const t = setInterval(() => setNow(Date.now()), 1000);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(p);
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [load]);

  // Each race of mine as a run that setup / prep / feedback attach to. Running order (seq) comes from
  // the heat sheet's LiveRC id (later rounds get higher ids) and the race number.
  const sheetRank = useMemo(() => sheetRanks(data?.heatSheets ?? []), [data?.heatSheets]);
  const runOf = useCallback(
    (r: MyRace): RunSession => {
      const { id, seq, label } = raceRun(eventId, sheetRank, r);
      return {
        id,
        transponder: r.tx,
        at: null,
        timeLabel: label,
        label,
        driver: r.driver,
        className: r.className,
        laps: 0,
        length: null,
        fast: r.result?.fastLap ?? null,
        avg: null,
        eventId,
        seq,
      };
    },
    [eventId, sheetRank],
  );
  const raceList = useMemo(() => (data?.mine ?? []).map((r) => ({ id: runOf(r).id, tx: r.tx, seq: runOf(r).seq })), [data?.mine, runOf]);
  const raceKey = raceList.map((r) => r.id).join(",");
  const loadNotes = useCallback(async () => {
    if (!raceList.length) return setNotes(null);
    try {
      const r = await fetch("/api/racer/race-notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ races: raceList }) });
      const d = await r.json();
      if (!d.error) setNotes(d);
    } catch {
      /* keep the last notes */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceKey]);
  useEffect(() => {
    loadNotes();
  }, [loadNotes]);
  const openPanel = (kind: "setup" | "prep" | "feedback", r: MyRace, t: Tx) => {
    setPanel({ kind, run: runOf(r), t });
    setFeed(kind);
    if (window.innerWidth < 1024) setTimeout(() => rightRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  };
  const closePanel = () => {
    setPanel(null);
    setFeed("scoring");
  };

  const est = useMemo(
    () => (data ? estimateStarts(data, timers.turnaroundSec, now) : null),
    [data, timers.turnaroundSec, now],
  );
  const startOf = (r: MyRace) =>
    est && r.queueIndex !== null ? est.starts[r.queueIndex] : null;

  // Alerts: race alert and tire sauce timer for each of my upcoming races
  useEffect(() => {
    if (!data || !est) return;
    for (const r of data.mine) {
      const start = startOf(r);
      if (start === null) continue;
      const left = (start - now) / 1000;
      const label = `${shortRound(r.round)} Race ${r.raceNo} · ${r.className}`;
      if (
        timers.tireSauceMin &&
        left <= timers.tireSauceMin * 60 &&
        left > 0 &&
        fire(`sauce:${r.key}:${r.tx}`)
      ) {
        chime("sauce");
        notify(
          "Sauce your tires",
          `${label} in about ${Math.ceil(left / 60)} min`,
        );
      }
      if (
        timers.alertMin > 0 &&
        left <= timers.alertMin * 60 &&
        left > -60 &&
        fire(`alert:${r.key}:${r.tx}`)
      ) {
        chime("race");
        notify(
          "Get ready to race",
          `${label} in about ${Math.ceil(Math.max(0, left) / 60)} min`,
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, data]);

  const upcoming = (data?.mine ?? [])
    .filter((r) => r.state === "upcoming")
    .sort((a, b) => a.queueIndex! - b.queueIndex!);
  const next = upcoming[0];
  const onTrack = data?.queue[0];
  const queuePos = useMemo(
    () => new Map((data?.queue ?? []).map((q, i) => [q.key, i])),
    [data],
  );
  const startFor = (key: string) => {
    const i = queuePos.get(key);
    return est && i !== undefined ? est.starts[i] : null;
  };
  const myNames = useMemo(() => new Set((data?.mine ?? []).map((m) => m.driver.toUpperCase())), [data]);
  const myTx = useMemo(() => new Set(txs.map((t) => t.number)), [txs]);
  // Heat info opens on the round with your next race, else the round running now
  const defaultRound =
    (next ?? null)?.key.split(":")[0] ?? onTrack?.key.split(":")[0] ?? null;
  const ago = data
    ? Math.round((now - new Date(data.fetchedAt).getTime()) / 1000)
    : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(340px,420px)_1fr]">
      {/* Left: my races */}
      <div className="space-y-3">
        <div className="flex items-center justify-end text-xs text-ink-muted">
          <button onClick={load} className="shrink-0 hover:text-accent">
            {error
              ? "Retry"
              : ago === null
                ? "Loading…"
                : `Updated ${ago < 5 ? "just now" : `${ago}s ago`} ↻`}
          </button>
        </div>
        {error && (
          <div className="rounded-md border border-red-900/60 bg-red-950/30 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {data && est && (
          <>
            {/* Track status */}
            <div className="rounded-md border border-line bg-surface-1 px-4 py-3 text-sm">
              {onTrack ? (
                <>
                  <div className="text-xs text-ink-muted">
                    {est.paused
                      ? "Next race when racing resumes"
                      : "On track / up next"}
                  </div>
                  <div className="text-ink-primary">
                    {shortRound(onTrack.round)} · Race {onTrack.raceNo} ·{" "}
                    {onTrack.className}
                    {onTrack.heat ? ` (${onTrack.heat})` : ""}
                  </div>
                </>
              ) : (
                <div className="text-ink-secondary">
                  No races left on the posted heat sheets.
                </div>
              )}
              {data.lastCompletedName && (
                <div className="mt-1 truncate text-xs text-ink-muted">
                  Last finished: {data.lastCompletedName}
                  {data.lastCompletedAt
                    ? ` at ${timeOfDay(new Date(data.lastCompletedAt).getTime())}`
                    : ""}
                </div>
              )}
            </div>

            {/* Next race hero */}
            {next ? (
              <NextHero
                r={next}
                start={startOf(next)!}
                now={now}
                paused={est.paused}
                timers={timers}
                ahead={next.queueIndex!}
                tx={txs.find((t) => t.number === next.tx)}
                // Your other cars: each one's next race, soonest first
                others={txs
                  .filter((t) => t.number !== next.tx)
                  .map((t) => {
                    const r = upcoming.find((u) => u.tx === t.number);
                    const st = r ? startOf(r) : null;
                    return r && st !== null && st !== undefined ? { r, start: st, tx: t, ahead: r.queueIndex! } : null;
                  })
                  .filter((x): x is NonNullable<typeof x> => !!x)
                  .sort((a, b) => a.start - b.start)}
              />
            ) : (
              data.rounds.length === 0 && (
                <div className="rounded-md border border-line bg-surface-1 p-4 text-sm text-ink-secondary">
                  Heat sheets aren&apos;t posted for this event yet. This
                  updates on its own once they are.
                </div>
              )
            )}

            {/* Per transponder / class */}
            {txs.map((t) => (
              <TxCard
                key={t.number}
                t={t}
                races={data.mine.filter((r) => r.tx === t.number)}
                startOf={startOf}
                now={now}
                trackSlug={trackSlug}
                nextKey={next?.key}
                notes={notes}
                runOf={runOf}
                date={today}
                models={models}
                onReload={loadNotes}
                onCarChanged={async () => {
                  router.refresh();
                  await loadNotes();
                }}
                onOpen={(kind, r) => openPanel(kind, r, t)}
              />
            ))}

            {data.mine.length > 0 && <SaveToLogbook kind="race" />}

            {est.paused && upcoming.length > 0 && (
              <p className="text-xs text-ink-muted">
                Nothing has finished in the last 45 minutes, so countdowns are
                counted from when racing restarts.
              </p>
            )}
            <p className="text-xs text-ink-muted">
              Times are estimates: race length + {len(timers.turnaroundSec)}{" "}
              turnaround for each race ahead of yours.{" "}
              <Link href="/racer/settings?tab=timer" className="text-accent">
                Adjust
              </Link>
            </p>
          </>
        )}
      </div>

      {/* Right: LiveRC live feed */}
      <div ref={rightRef} className="flex min-h-[70vh] flex-col overflow-hidden rounded-md border border-line bg-surface-1 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
        <div className="flex flex-wrap items-center gap-1 border-b border-line p-1">
          {(["scoring", "live", "heats", "results", ...(panel ? [panel.kind] : [])] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFeed(f)}
              className={`rounded px-3 py-1 text-sm ${feed === f ? "bg-surface-2 text-ink-primary" : "text-ink-secondary hover:text-ink-primary"}`}
            >
              {f === "setup"
                ? "New setup"
                : f === "prep"
                  ? "Prep"
                  : f === "feedback"
                    ? "Feedback"
                    : f === "scoring"
                ? "Live timing"
                : f === "live"
                  ? "Video + timing"
                  : f === "heats"
                    ? "Heat info"
                    : "Results & rankings"}
            </button>
          ))}
          <a
            href={
              feed === "heats" || feed === "results"
                ? `https://${trackSlug}.liverc.com/results/?p=view_event&id=${eventId}`
                : `https://${trackSlug}.liverc.com/live/${feed === "scoring" ? "scoring/" : ""}`
            }
            target="_blank"
            rel="noreferrer"
            className="ml-auto px-3 py-1 text-sm text-ink-muted hover:text-accent"
          >
            Open LiveRC ↗
          </a>
        </div>
        {panel && feed === panel.kind ? (
          panel.kind === "setup" ? (
            <SetupDraft
              key={panel.run.id}
              carId={panel.t.carId ?? ""}
              session={panel.run}
              date={today}
              baseSetupId={notes?.setupOf[panel.run.id]?.setupId ?? null}
              versions={(panel.t.carId && notes?.versions[panel.t.carId]) || []}
              onSaved={async () => (await loadNotes(), closePanel())}
              onCancel={closePanel}
            />
          ) : panel.kind === "prep" ? (
            <PrepPanel key={panel.run.id} session={panel.run} date={today} onSaved={async () => (await loadNotes(), closePanel())} onCancel={closePanel} />
          ) : (
            <FeedbackPanel key={panel.run.id} session={panel.run} date={today} onSaved={async () => (await loadNotes(), closePanel())} onCancel={closePanel} />
          )
        ) : feed === "results" ? (
          <Standings trackSlug={trackSlug} rankings={data?.rankings ?? []} myNames={myNames} />
        ) : feed === "heats" ? (
          <HeatInfo
            trackSlug={trackSlug}
            eventId={eventId}
            heatSheets={data?.heatSheets ?? []}
            myTx={myTx}
            defaultId={defaultRound}
            startFor={startFor}
            paused={est?.paused ?? false}
          />
        ) : (
          feed === "scoring" ? (
            <LiveScoring trackSlug={trackSlug} />
          ) : (
            <iframe
              title="LiveRC video and timing"
              src={`https://${trackSlug}.liverc.com/live/`}
              className="w-full flex-1 bg-white"
              allow="autoplay; fullscreen"
            />
          )
        )}
      </div>
    </div>
  );
}

function NextHero({
  r,
  start,
  now,
  paused,
  timers,
  ahead,
  tx,
  others = [],
}: {
  r: MyRace;
  start: number;
  now: number;
  paused: boolean;
  timers: Timers;
  ahead: number;
  tx?: Tx;
  others?: { r: MyRace; start: number; tx: Tx; ahead: number }[];
}) {
  const left = (start - now) / 1000;
  const live = left <= 0 && !paused;
  const alertAt = timers.alertMin > 0 ? left - timers.alertMin * 60 : null;
  const sauceAt = timers.tireSauceMin ? left - timers.tireSauceMin * 60 : null;
  const urgent = timers.alertMin > 0 && left <= timers.alertMin * 60;

  return (
    <div
      className={`rounded-md border p-4 ${urgent ? "border-warn bg-warn/10" : "border-accent/50 bg-accent/5"}`}
    >
      <div className="text-xs uppercase tracking-wide text-ink-muted">
        Your next race
      </div>
      <div className="mt-1 text-sm text-ink-primary">
        {tx?.classLabel || r.className}
        {tx?.carLabel ? (
          <span className="text-ink-muted"> · {tx.carLabel}</span>
        ) : null}
      </div>
      <div
        className={`mt-1 font-mono text-6xl font-medium tabular-nums leading-none ${urgent ? "text-warn" : "text-accent"}`}
      >
        {live ? "NOW" : clock(left)}
      </div>
      <div className="mt-2 text-sm text-ink-secondary">
        {shortRound(r.round)} · Race {r.raceNo}
        {r.heat ? ` · ${r.heat}` : ""} · {len(r.lengthSec)} · Car #{r.carNo}
      </div>
      <div className="text-xs text-ink-muted">
        {ahead === 0
          ? "First in line"
          : `${ahead} race${ahead === 1 ? "" : "s"} ahead`}
        {!paused && ` · about ${timeOfDay(start)}`}
      </div>
      {(sauceAt !== null || alertAt !== null) && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {sauceAt !== null && (
            <span
              className={`rounded px-2 py-1 ${sauceAt <= 0 ? "bg-warn/20 text-warn" : "bg-surface-2 text-ink-secondary"}`}
            >
              {sauceAt <= 0 ? "Sauce tires now" : `Sauce in ${clock(sauceAt)}`}
            </span>
          )}
          {alertAt !== null && (
            <span
              className={`rounded px-2 py-1 ${alertAt <= 0 ? "bg-accent/20 text-accent" : "bg-surface-2 text-ink-secondary"}`}
            >
              {alertAt <= 0 ? "Get ready" : `Alert in ${clock(alertAt)}`}
            </span>
          )}
        </div>
      )}
      {others.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-line/60 pt-3">
          <div className="text-[10px] uppercase tracking-wide text-ink-muted">Your other cars</div>
          {others.map((o) => {
            const l = (o.start - now) / 1000;
            const soon = timers.alertMin > 0 && l <= timers.alertMin * 60;
            return (
              <div key={o.r.key + o.tx.number} className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm text-ink-primary">{o.tx.classLabel || o.r.className}</div>
                  <div className="truncate text-xs text-ink-muted">
                    {shortRound(o.r.round)} · Race {o.r.raceNo}
                    {o.r.heat ? ` · ${o.r.heat}` : ""} · {o.ahead} race{o.ahead === 1 ? "" : "s"} ahead
                    {!paused && ` · about ${timeOfDay(o.start)}`}
                  </div>
                </div>
                <div className={`shrink-0 font-mono text-2xl tabular-nums ${soon ? "text-warn" : "text-ink-primary"}`}>
                  {l <= 0 && !paused ? "NOW" : clock(l)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TxCard({
  t,
  races,
  startOf,
  now,
  trackSlug,
  nextKey,
  notes,
  runOf,
  date,
  models,
  onReload,
  onCarChanged,
  onOpen,
}: {
  t: Tx;
  races: MyRace[];
  startOf: (r: MyRace) => number | null;
  now: number;
  trackSlug: string;
  nextKey?: string;
  notes: RaceNotes | null;
  runOf: (r: MyRace) => RunSession;
  date: string;
  models: ModelChoice[];
  onReload: () => Promise<void> | void;
  onCarChanged: () => Promise<void> | void;
  onOpen: (kind: "setup" | "prep" | "feedback", r: MyRace) => void;
}) {
  const className = races[0]?.className;
  const [picking, setPicking] = useState<string | null>(null);
  return (
    <div className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-ink-primary">
            {t.classLabel || className || "Transponder"}
          </div>
          <div className="truncate text-xs text-ink-muted">
            <span className="font-mono">{t.number}</span>
            {className && t.classLabel && className !== t.classLabel
              ? ` · ${className}`
              : ""}
          </div>
          <div className="mt-1">
            <CarPicker number={t.number} carId={t.carId} date={date} models={models} onChanged={onCarChanged} />
          </div>
        </div>
        {t.carId && (
          <Link
            href={`/garage/${t.carId}`}
            className="shrink-0 text-xs text-accent"
          >
            Setup ›
          </Link>
        )}
      </div>
      {races.length === 0 ? (
        <p className="text-xs text-warn">Not on any posted heat sheet yet.</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {races.map((r) => {
            const start = startOf(r);
            return (
              <li key={r.key} className="py-1.5">
              <div
                className={`flex justify-between gap-2 ${r.state === "done" && r.result ? "flex-col" : "items-center"} ${r.key === nextKey ? "text-ink-primary" : ""}`}
              >
                <span
                  className={
                    r.state === "done" ? "text-ink-muted" : "text-ink-secondary"
                  }
                >
                  {shortRound(r.round)} · R{r.raceNo}
                  {r.heat ? ` · ${r.heat}` : ""}
                </span>
                {r.state === "done" ? (
                  <DoneStats r={r} trackSlug={trackSlug} />
                ) : r.state === "skipped" ? (
                  <span className="text-xs text-warn">
                    Not run yet, may be re-run
                  </span>
                ) : (
                  <span className="font-mono text-sm tabular-nums text-accent">
                    {start !== null ? clock((start - now) / 1000) : "…"}
                  </span>
                )}
              </div>
              {(() => {
                const run = runOf(r);
                const info = notes?.setupOf[run.id];
                return (
                  <>
                    <div className="mt-1 flex justify-end gap-1.5">
                      <SetupChip
                        info={info}
                        setup={info?.setupId ? notes?.setups[info.setupId] : undefined}
                        open={picking === run.id}
                        onClick={(e) => (e.stopPropagation(), setPicking((p) => (p === run.id ? null : run.id)))}
                      />
                      <PrepChip has={!!notes?.prepped.includes(run.id)} onClick={() => onOpen("prep", r)} />
                      <FeedbackChip has={!!notes && run.id in notes.feedback} rating={notes?.feedback[run.id] ?? null} onClick={() => onOpen("feedback", r)} />
                    </div>
                    {picking === run.id && notes && (
                      <div className="mt-2">
                        <SetupPicker
                          t={t}
                          session={run}
                          date={date}
                          info={info}
                          setups={notes.setups}
                          versions={(t.carId && notes.versions[t.carId]) || []}
                          onDone={async () => {
                            await onReload();
                            setPicking(null);
                          }}
                          onCancel={() => setPicking(null)}
                          onNewVersion={() => {
                            setPicking(null);
                            onOpen("setup", r);
                          }}
                        />
                      </div>
                    )}
                  </>
                );
              })()}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

function DoneStats({ r, trackSlug }: { r: MyRace; trackSlug: string }) {
  const href = r.resultId
    ? `https://${trackSlug}.liverc.com/results/?p=view_race_result&id=${r.resultId}`
    : null;
  if (!r.result) {
    return href ? (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="text-xs text-ink-muted hover:text-accent"
      >
        Done · results ↗
      </a>
    ) : (
      <span className="text-xs text-ink-muted">Done</span>
    );
  }
  const x = r.result;
  return (
    <a
      href={href ?? undefined}
      target="_blank"
      rel="noreferrer"
      className="group grid w-full grid-cols-[3.5rem_1fr_1fr_4rem] items-baseline gap-x-2"
      title="Open results on LiveRC"
    >
      <span className="text-[10px] uppercase text-ink-muted">Place</span>
      <span className="text-[10px] uppercase text-ink-muted">Laps/Time</span>
      <span className="text-[10px] uppercase text-ink-muted">Fast lap</span>
      <span className="text-[10px] uppercase text-ink-muted">Consist.</span>
      <span
        className={`font-mono text-sm ${x.pos === 1 ? "text-warn" : "text-ink-primary"} group-hover:text-accent`}
      >
        {ordinal(x.pos)}
        <span className="text-ink-muted">/{x.of}</span>
      </span>
      <span className="font-mono text-sm text-ink-secondary">
        {x.lapsTime ?? "–"}
      </span>
      <span className="font-mono text-sm text-ink-secondary">
        {x.fastLap ?? "–"}
        {x.fastLapNo ? (
          <span className="text-[10px] text-ink-muted"> L{x.fastLapNo}</span>
        ) : null}
      </span>
      <span className="font-mono text-sm text-ink-secondary">
        {x.consistency ?? "–"}
      </span>
    </a>
  );
}
