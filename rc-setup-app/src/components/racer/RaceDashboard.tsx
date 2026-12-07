"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chime, notify } from "@/lib/alerts";
import { estimateStarts, type MyRace, type Schedule } from "@/lib/raceSchedule";
import { HeatInfo } from "./HeatInfo";
import { Standings } from "./Standings";

type Tx = {
  number: string;
  classLabel: string | null;
  carModelId: string | null;
  carLabel: string | null;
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
const shortRound = (r: string) =>
  r.replace(/Qualifier Round\s*/i, "Q").replace(/Main Events/i, "Mains");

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
}: {
  trackSlug: string;
  eventId: string;
  txs: Tx[];
  timers: Timers;
}) {
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [feed, setFeed] = useState<"scoring" | "live" | "heats" | "results">("scoring");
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
              />
            ))}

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
      <div className="flex min-h-[70vh] flex-col overflow-hidden rounded-md border border-line bg-surface-1 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]">
        <div className="flex items-center gap-1 border-b border-line p-1">
          {(["scoring", "live", "heats", "results"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFeed(f)}
              className={`rounded px-3 py-1 text-sm ${feed === f ? "bg-surface-2 text-ink-primary" : "text-ink-secondary hover:text-ink-primary"}`}
            >
              {f === "scoring"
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
        {feed === "results" ? (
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
          <iframe
            key={feed}
            title="LiveRC live timing"
            src={`https://${trackSlug}.liverc.com/live/${feed === "scoring" ? "scoring/" : ""}`}
            className="w-full flex-1 bg-white"
            allow="autoplay; fullscreen"
          />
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
}: {
  r: MyRace;
  start: number;
  now: number;
  paused: boolean;
  timers: Timers;
  ahead: number;
  tx?: Tx;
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
}: {
  t: Tx;
  races: MyRace[];
  startOf: (r: MyRace) => number | null;
  now: number;
  trackSlug: string;
  nextKey?: string;
}) {
  const className = races[0]?.className;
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
            {t.carLabel ? ` · ${t.carLabel}` : ""}
          </div>
        </div>
        {t.carModelId && (
          <Link
            href={`/models/${t.carModelId}`}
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
              <li
                key={r.key}
                className={`flex justify-between gap-2 py-1.5 ${r.state === "done" && r.result ? "flex-col" : "items-center"} ${r.key === nextKey ? "text-ink-primary" : ""}`}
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
