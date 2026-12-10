"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Insights, Run, Stat } from "@/lib/insights";

type Tx = {
  number: string;
  classLabel: string | null;
  carLabel: string | null;
};
type Key = "best" | "top5" | "avg" | "top3" | "cons";

const STATS: {
  key: Key;
  label: string;
  short: string;
  higher?: boolean;
  pct?: boolean;
}[] = [
  { key: "best", label: "Best lap", short: "Best lap" },
  { key: "top5", label: "Top 5 avg", short: "Top 5" },
  { key: "avg", label: "Avg lap", short: "Avg lap" },
  { key: "top3", label: "Best 3 consec", short: "Best 3 consec" },
  {
    key: "cons",
    label: "Consistency",
    short: "Consistency",
    higher: true,
    pct: true,
  },
];
const DRIVER_COLORS = ["#ED93B1", "#7F77DD", "#EF9F27", "#85B7EB", "#97C459"];
const ok = (n: number) => Number.isFinite(n) && n > 0;
const mean = (xs: number[]) => {
  const v = xs.filter(ok);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};
const median = (xs: number[]) => {
  const v = xs.filter(ok).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const bestOf = (xs: number[], higher?: boolean) => {
  const v = xs.filter(ok);
  return v.length ? (higher ? Math.max(...v) : Math.min(...v)) : NaN;
};
const fmt = (n: number, k: Key) =>
  !ok(n) ? "–" : k === "cons" ? `${n.toFixed(1)}%` : n.toFixed(3);
const fmtDay = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
/** One key per driver however LiveRC capitalised or spaced the name ("Dustin Rhodes" = "DUSTIN  RHODES"). */
const dk = (d: string) => d.toUpperCase().replace(/\s+/g, " ").trim();
const title = (d: string) =>
  d.toLowerCase().replace(/(^|\s|-)\S/g, (c) => c.toUpperCase());
const carName = (t: Tx) =>
  t.classLabel || t.carLabel?.split(" · ")[0] || t.number;

/**
 * The dashboard's insights panel: metrics for the selected car(s) over the joined days, a compare picker
 * (your runs, the class field, or drivers in your class) and a chart of the chosen stat by run / round.
 */
export function InsightsPanel({
  txs,
  only,
  eventName,
}: {
  txs: Tx[];
  only: string | null;
  eventName: string | null;
}) {
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [stat, setStat] = useState<Key>("best");
  const [field, setField] = useState(false);
  const [drivers, setDrivers] = useState<string[]>([]);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const r = await fetch("/api/racer/insights", { cache: "no-store" });
      const d = await r.json();
      if (id !== seq.current) return;
      if (d.error) setError(d.error);
      else {
        setError(null);
        setData(d);
      }
    } catch {
      if (id === seq.current)
        setError("Couldn't reach the app. Check your connection.");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const join = async (from: string | null, to: string | null) => {
    setRangeOpen(false);
    await fetch("/api/racer/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from, to }),
    });
    load();
  };

  const sync = async () => {
    if (!data) return;
    const back = Math.max(
      1,
      Math.ceil(
        (Date.now() - Date.parse(`${data.range.from}T00:00:00`)) / (30 * 864e5),
      ) + 1,
    );
    setSyncing("Reading practice days from LiveRC…");
    try {
      for (let i = 0; i < 40; i++) {
        const r = await fetch("/api/racer/practice/sync", {
          method: "POST",
          body: JSON.stringify({ months: back }),
        });
        const d = await r.json();
        if (d.error) {
          setError(d.error);
          break;
        }
        setSyncing(
          `Reading practice days… ${d.daysScanned}/${d.daysTotal} days`,
        );
        if (d.done) break;
      }
    } finally {
      setSyncing(null);
      load();
    }
  };

  const shown = useMemo(
    () => (only ? txs.filter((t) => t.number === only) : txs),
    [txs, only],
  );
  const runs = useMemo(
    () =>
      (data?.runs ?? []).filter((r) => shown.some((t) => t.number === r.tx)),
    [data, shown],
  );
  const one = shown.length === 1 ? shown[0] : null;
  const def = STATS.find((s) => s.key === stat)!;

  // Drivers in your class over these runs, fastest first
  const classDrivers = useMemo(() => {
    if (!one) return [];
    const best = new Map<string, number>();
    for (const r of runs)
      for (const f of r.field) {
        const v = f.s.best;
        const key = dk(f.driver);
        if (!best.has(key)) best.set(key, Infinity);
        if (ok(v) && v < best.get(key)!) best.set(key, v);
      }
    return [...best.entries()].sort((a, b) => a[1] - b[1]).map(([d]) => d);
  }, [runs, one]);
  useEffect(
    () => setDrivers((ds) => ds.filter((d) => classDrivers.includes(d))),
    [classDrivers],
  );
  const toggleDriver = (d: string) =>
    setDrivers((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d].slice(-5)));

  const range = data?.range;
  const joined = range ? range.from !== range.baseFrom || range.to !== range.baseTo : false;
  const dayCount = range
    ? Math.round((Date.parse(range.to) - Date.parse(range.from)) / 864e5) + 1
    : 0;

  return (
    <section
      className="rounded-xl border border-line bg-surface-1 p-4"
      aria-label="Insights"
    >
      {/* Session bar */}
      <div className="flex flex-wrap items-center gap-2">
        {range?.eventDate && eventName && (
          <span className="rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-xs text-accent">
            {eventName} · {fmtDay(range.baseFrom)}
            {range.baseTo !== range.baseFrom ? `–${fmtDay(range.baseTo).replace(/^\w+ /, "")}` : ""}
          </span>
        )}
        {data?.suggest && !joined && (
          <button
            onClick={() => join(data.suggest!.from, data.suggest!.to)}
            className="rounded-full border border-line px-3 py-1 text-xs text-ink-primary hover:border-accent/50 hover:text-accent"
            title="Join the practice days before the race into one view"
          >
            {data.suggest.label}
          </button>
        )}
        {joined && (
          <button
            onClick={() => join(null, null)}
            className="rounded-full border border-line px-3 py-1 text-xs text-ink-secondary hover:text-ink-primary"
            title="Back to the event's own days"
          >
            Joined · Unjoin ✕
          </button>
        )}
        <div className="relative ml-auto">
          <button
            onClick={() => setRangeOpen((o) => !o)}
            aria-expanded={rangeOpen}
            className="rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink-primary hover:border-accent/40"
          >
            {range
              ? `${fmtDay(range.from)}${range.from !== range.to ? ` – ${fmtDay(range.to)}` : ""} · ${dayCount} day${dayCount === 1 ? "" : "s"}`
              : "Days"}{" "}
            ▾
          </button>
          {rangeOpen && range && (
            <RangeForm
              range={range}
              onJoin={join}
              onClose={() => setRangeOpen(false)}
            />
          )}
        </div>
      </div>

      {data?.needsSync && (
        <p className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-2 px-3 py-2 text-xs text-ink-secondary">
          <span>
            {syncing ??
              "Some practice days in this range haven't been read from LiveRC yet."}
          </span>
          {!syncing && (
            <button onClick={sync} className="font-medium text-accent">
              Sync now
            </button>
          )}
        </p>
      )}
      {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      {data?.warnings.map((w) => (
        <p key={w} className="mt-2 text-xs text-warn">
          {w}
        </p>
      ))}

      {/* Metrics per car */}
      <div className="mt-3 space-y-3">
        {loading && !data ? (
          <p className="text-sm text-ink-muted">Loading your runs…</p>
        ) : (
          shown.map((t) => (
            <Metrics
              key={t.number}
              tx={t}
              runs={runs.filter((r) => r.tx === t.number)}
              multi={shown.length > 1}
            />
          ))
        )}
      </div>

      {/* Compare */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-ink-muted">Compare with</span>
        <Chip
          on={!field && !drivers.length}
          onClick={() => (setField(false), setDrivers([]))}
        >
          My runs
        </Chip>
        {one ? (
          <>
            <Chip on={field} onClick={() => setField((f) => !f)}>
              Class field
            </Chip>
            {[...classDrivers.slice(0, 10), ...drivers.filter((d) => !classDrivers.slice(0, 10).includes(d))].map((d) => (
              <Chip key={d} on={drivers.includes(d)} onClick={() => toggleDriver(d)}>
                {title(d)}
              </Chip>
            ))}
            <DriverPicker all={classDrivers} picked={drivers} onPick={toggleDriver} />
          </>
        ) : (
          <span className="text-xs text-ink-muted">
            Pick one car above to compare with your class
          </span>
        )}
      </div>

      {/* Stat picker */}
      <div
        className="mt-3 inline-flex flex-wrap rounded-md border border-line bg-surface-2 p-0.5"
        role="tablist"
        aria-label="Stat"
      >
        {STATS.map((s) => (
          <button
            key={s.key}
            role="tab"
            aria-selected={stat === s.key}
            onClick={() => setStat(s.key)}
            className={`rounded px-2.5 py-1 text-xs ${stat === s.key ? "bg-surface-1 font-medium text-ink-primary" : "text-ink-secondary hover:text-ink-primary"}`}
          >
            {s.short}
          </button>
        ))}
      </div>

      <Chart
        runs={runs}
        cars={shown}
        stat={def}
        field={!!one && field}
        drivers={one ? drivers : []}
      />
      {one && runs.length > 0 && <Summary runs={runs} stat={def} />}
    </section>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
        on
          ? "border-accent bg-accent/15 text-accent"
          : "border-line text-ink-secondary hover:border-accent/40 hover:text-ink-primary"
      }`}
    >
      {children}
    </button>
  );
}

/** "+ Driver": search every driver in your class over these days, beyond the quick picks. */
function DriverPicker({ all, picked, onPick }: { all: string[]; picked: string[]; onPick: (d: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const words = dk(q).split(" ").filter(Boolean);
  const list = all.filter((d) => words.every((w) => d.includes(w)));
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="rounded-full border border-dashed border-line px-2.5 py-0.5 text-xs text-ink-secondary hover:border-accent/40 hover:text-ink-primary"
      >
        + Driver
      </button>
      {open && (
        <div className="absolute left-0 z-20 mt-1 w-64 rounded-lg border border-line bg-surface-1 p-2 shadow-lg">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              if (e.key === "Enter" && list[0]) {
                onPick(list[0]);
                setQ("");
              }
            }}
            placeholder="Search drivers in your class"
            aria-label="Search drivers"
            className="w-full rounded-md border border-line bg-surface-2 px-2 py-1 text-xs text-ink-primary outline-none focus:border-accent"
          />
          <ul className="mt-1 max-h-56 overflow-auto text-xs">
            {list.map((d) => (
              <li key={d}>
                <button
                  onClick={() => onPick(d)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-surface-2 ${picked.includes(d) ? "text-accent" : "text-ink-primary"}`}
                >
                  {title(d)}
                  {picked.includes(d) && <span aria-hidden="true">✓</span>}
                </button>
              </li>
            ))}
            {!list.length && (
              <li className="px-2 py-1.5 text-ink-muted">
                No driver by that name in your class on these days. Join more days to widen the list.
              </li>
            )}
          </ul>
          <p className="mt-1 px-2 text-[10px] text-ink-muted">{all.length} drivers in your class · up to 5 on the chart</p>
        </div>
      )}
    </div>
  );
}

function RangeForm({
  range,
  onJoin,
  onClose,
}: {
  range: Insights["range"];
  onJoin: (f: string | null, t: string | null) => void;
  onClose: () => void;
}) {
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  return (
    <div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-line bg-surface-1 p-3 shadow-lg">
      <p className="mb-2 text-xs text-ink-secondary">
        Join these days into one view
      </p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-ink-muted">
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-0.5 w-full rounded-md border border-line bg-surface-2 px-2 py-1 text-xs text-ink-primary"
          />
        </label>
        <label className="text-[11px] text-ink-muted">
          To
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className="mt-0.5 w-full rounded-md border border-line bg-surface-2 px-2 py-1 text-xs text-ink-primary"
          />
        </label>
      </div>
      <div className="mt-3 flex items-center justify-between">
        {range.eventDate ? (
          <button
            onClick={() => onJoin(null, null)}
            className="text-xs text-ink-muted hover:text-ink-primary"
          >
            Event days only
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button onClick={onClose} className="text-xs text-ink-muted">
            Cancel
          </button>
          <button
            onClick={() => onJoin(from, to)}
            className="rounded-md bg-accent px-3 py-1 text-xs font-medium text-on-accent"
          >
            Join days
          </button>
        </div>
      </div>
    </div>
  );
}

function Metrics({ tx, runs, multi }: { tx: Tx; runs: Run[]; multi: boolean }) {
  const me = runs.map((r) => r.me);
  const days = new Set(runs.map((r) => r.date)).size;
  const tiles: [string, string, boolean?][] = [
    ["Runs", String(runs.length)],
    ["Days", String(days)],
    ["Laps", String(me.reduce((a, s) => a + (s.laps || 0), 0))],
    ["Best lap", fmt(bestOf(me.map((s) => s.best)), "best"), true],
    ["Top 5", fmt(bestOf(me.map((s) => s.top5)), "top5")],
    ["Avg lap", fmt(mean(me.map((s) => s.avg)), "avg")],
    ["Best 3", fmt(bestOf(me.map((s) => s.top3)), "top3")],
    ["Consist.", fmt(mean(me.map((s) => s.cons)), "cons")],
  ];
  return (
    <div>
      {multi || tx.carLabel ? (
        <p className="mb-1.5 text-xs text-ink-secondary">
          {tx.classLabel ?? tx.number}
          {tx.carLabel
            ? ` · ${tx.carLabel.split(" · ").slice(1).join(" · ") || tx.carLabel}`
            : ""}
        </p>
      ) : null}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
        {tiles.map(([k, v, hi]) => (
          <div key={k} className="rounded-md bg-surface-2 px-2.5 py-2">
            <div className="truncate text-[10px] uppercase tracking-wide text-ink-muted">
              {k}
            </div>
            <div
              className={`font-mono text-base ${hi ? "text-accent" : "text-ink-primary"}`}
            >
              {v}
            </div>
          </div>
        ))}
      </div>
      {!runs.length && (
        <p className="mt-1 text-xs text-ink-muted">
          No runs on these days yet.
        </p>
      )}
    </div>
  );
}

/** You / fastest / middle of the field for the chosen stat over the joined runs. */
function Summary({
  runs,
  stat,
}: {
  runs: Run[];
  stat: (typeof STATS)[number];
}) {
  const you = bestOf(
    runs.map((r) => r.me[stat.key]),
    stat.higher,
  );
  const per = new Map<string, number>();
  for (const r of runs)
    for (const f of r.field) {
      const v = f.s[stat.key];
      if (!ok(v)) continue;
      const key = dk(f.driver);
      const cur = per.get(key);
      if (cur === undefined || (stat.higher ? v > cur : v < cur))
        per.set(key, v);
    }
  const all = [...per.entries()];
  const top = all.sort((a, b) => (stat.higher ? b[1] - a[1] : a[1] - b[1]))[0];
  const mid = median(all.map((x) => x[1]));
  if (!all.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
      <span className="text-ink-muted">{stat.label}</span>
      <span>
        <span className="text-ink-secondary">You </span>
        <span className="font-mono text-accent">{fmt(you, stat.key)}</span>
      </span>
      {top && (
        <span>
          <span className="text-ink-secondary">Fastest </span>
          <span className="font-mono text-ink-primary">
            {fmt(top[1], stat.key)}
          </span>
          <span className="text-ink-muted"> {title(top[0])}</span>
        </span>
      )}
      <span>
        <span className="text-ink-secondary">Middle </span>
        <span className="font-mono text-ink-primary">{fmt(mid, stat.key)}</span>
      </span>
      <span className="text-ink-muted">{all.length + 1} drivers</span>
    </div>
  );
}

function Chart({
  runs,
  cars,
  stat,
  field,
  drivers,
}: {
  runs: Run[];
  cars: Tx[];
  stat: (typeof STATS)[number];
  field: boolean;
  drivers: string[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!runs.length)
    return (
      <div className="mt-3 rounded-md border border-dashed border-line p-6 text-center text-xs text-ink-muted">
        Nothing to chart for these days.
      </div>
    );

  const W = 640,
    H = 200,
    L = 44,
    R = 10,
    T = 12,
    B = 34;
  const k = stat.key;
  const xs = (i: number) =>
    runs.length === 1
      ? L + (W - L - R) / 2
      : L + (i * (W - L - R)) / (runs.length - 1);
  const series: {
    name: string;
    pts: (number | null)[];
    color: string;
    dash?: string;
    width?: number;
  }[] = [];
  cars.forEach((c, ci) =>
    series.push({
      name: carName(c),
      pts: runs.map((r) => (r.tx === c.number && ok(r.me[k]) ? r.me[k] : null)),
      color: "rgb(var(--accent))",
      dash: ci === 0 ? undefined : "6 4",
      width: 2,
    }),
  );
  if (field) {
    series.push({
      name: "Fastest",
      pts: runs.map((r) => {
        const v = bestOf(
          r.field.map((f) => f.s[k]),
          stat.higher,
        );
        return ok(v) ? v : null;
      }),
      color: "rgb(var(--ink-secondary))",
      dash: "5 4",
    });
    series.push({
      name: "Middle",
      pts: runs.map((r) => {
        const v = median(r.field.map((f) => f.s[k]));
        return ok(v) ? v : null;
      }),
      color: "rgb(var(--ink-muted))",
      dash: "2 3",
    });
  }
  drivers.forEach((d, i) =>
    series.push({
      name: title(d),
      pts: runs.map((r) => {
        const v = bestOf(
          r.field.filter((f) => dk(f.driver) === d).map((f) => f.s[k]),
          stat.higher,
        );
        return v !== undefined && ok(v) ? v : null;
      }),
      color: DRIVER_COLORS[i % DRIVER_COLORS.length],
      width: 1.5,
    }),
  );
  const vals = series.flatMap((s) =>
    s.pts.filter((v): v is number => v !== null),
  );
  if (!vals.length)
    return (
      <div className="mt-3 rounded-md border border-dashed border-line p-6 text-center text-xs text-ink-muted">
        No {stat.label.toLowerCase()} for these runs
        {k === "top3" || k === "cons" || k === "top5"
          ? " (practice runs need their laps synced)"
          : ""}
        .
      </div>
    );
  let lo = Math.min(...vals),
    hi = Math.max(...vals);
  // Keep the outliers (crashes, first runs) from flattening everything else
  const sorted = [...vals].sort((a, b) => a - b);
  const p90 = sorted[Math.floor(sorted.length * 0.9)];
  if (!stat.higher && hi > p90 * 1.15) hi = p90 * 1.15;
  const pad = (hi - lo) * 0.1 || 0.1;
  lo -= pad;
  hi += pad;
  const yv = (v: number) =>
    stat.higher
      ? T + ((hi - v) / (hi - lo)) * (H - T - B)
      : T + ((v - lo) / (hi - lo)) * (H - T - B);
  const clamp = (v: number) => Math.max(T, Math.min(H - B, yv(v)));
  const ticks = [0, 0.5, 1].map((f) => lo + f * (hi - lo));

  // Day breaks and labels
  const breaks: { i: number; label: string; show: boolean }[] = [];
  let lastX = -1e9;
  runs.forEach((r, i) => {
    const prev = runs[i - 1];
    if (!prev || prev.date !== r.date || prev.kind !== r.kind) {
      // Skip a label that would run into the one before it (a day with a single run)
      const show = xs(i) - lastX > 82;
      if (show) lastX = xs(i);
      breaks.push({ i, label: `${r.kind === "race" ? "Race" : "Practice"} ${fmtDay(r.date)}`, show });
    }
  });

  const path = (pts: (number | null)[]) => {
    let d = "";
    let pen = false;
    pts.forEach((v, i) => {
      if (v === null) return; // skip gaps: connect this series' own points
      d += `${pen ? "L" : "M"}${xs(i).toFixed(1)},${clamp(v).toFixed(1)} `;
      pen = true;
    });
    return d;
  };

  const hr = hover !== null ? runs[hover] : null;
  return (
    <div className="mt-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`${stat.label} by run`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = (
            e.currentTarget as SVGSVGElement
          ).getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          const i =
            runs.length === 1
              ? 0
              : Math.round(((px - L) / (W - L - R)) * (runs.length - 1));
          setHover(Math.max(0, Math.min(runs.length - 1, i)));
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={L}
              x2={W - R}
              y1={yv(t)}
              y2={yv(t)}
              stroke="rgb(var(--line))"
              strokeWidth={0.5}
            />
            <text
              x={L - 6}
              y={yv(t) + 3}
              textAnchor="end"
              fontSize={10}
              fill="rgb(var(--ink-muted))"
            >
              {stat.pct ? t.toFixed(0) : t.toFixed(2)}
            </text>
          </g>
        ))}
        {breaks.map((b) => (
          <g key={b.i}>
            {b.i > 0 && (
              <line
                x1={xs(b.i) - (W - L - R) / Math.max(1, runs.length - 1) / 2}
                x2={xs(b.i) - (W - L - R) / Math.max(1, runs.length - 1) / 2}
                y1={T}
                y2={H - B + 4}
                stroke="rgb(var(--line))"
                strokeDasharray="3 3"
              />
            )}
            {b.show && (
              <text
                x={xs(b.i) > W - 90 ? W - R : Math.max(L, xs(b.i) - 4)}
                textAnchor={xs(b.i) > W - 90 ? "end" : "start"}
                y={H - 8}
                fontSize={10}
                fill="rgb(var(--ink-muted))"
              >
                {b.label}
              </text>
            )}
          </g>
        ))}
        {runs.map((r, i) =>
          r.kind === "race" ? (
            <text
              key={r.key}
              x={xs(i)}
              y={H - B + 14}
              textAnchor={xs(i) > W - 24 ? "end" : "middle"}
              fontSize={9}
              fill="rgb(var(--ink-secondary))"
            >
              {r.label}
            </text>
          ) : null,
        )}
        {hover !== null && (
          <line
            x1={xs(hover)}
            x2={xs(hover)}
            y1={T}
            y2={H - B}
            stroke="rgb(var(--ink-muted))"
            strokeWidth={0.5}
          />
        )}
        {series.map((s) => (
          <g key={s.name}>
            <path
              d={path(s.pts)}
              fill="none"
              stroke={s.color}
              strokeWidth={s.width ?? 1.25}
              strokeDasharray={s.dash}
            />
            {s.pts.map((v, i) =>
              v === null ? null : (
                <circle
                  key={i}
                  cx={xs(i)}
                  cy={clamp(v)}
                  r={hover === i ? 3.5 : 2.2}
                  fill={s.color}
                />
              ),
            )}
          </g>
        ))}
      </svg>
      <div className="mt-1 flex min-h-[1.25rem] flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
        {hr ? (
          <>
            <span className="text-ink-primary">
              {hr.label}
              {hr.kind === "race" ? ` · ${fmtDay(hr.date)}` : ""}
            </span>
            {series.map((s) => {
              const v = s.pts[hover!];
              return v === null ? null : (
                <span key={s.name}>
                  <span style={{ color: s.color }}>●</span>{" "}
                  <span className="text-ink-secondary">{s.name}</span>{" "}
                  <span className="font-mono text-ink-primary">
                    {fmt(v, stat.key)}
                  </span>
                </span>
              );
            })}
          </>
        ) : (
          series.map((s) => (
            <span
              key={s.name}
              className="flex items-center gap-1 text-ink-secondary"
            >
              <svg width="18" height="6" aria-hidden="true">
                <line
                  x1="0"
                  x2="18"
                  y1="3"
                  y2="3"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeDasharray={s.dash}
                />
              </svg>
              {s.name}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

export type { Stat };
