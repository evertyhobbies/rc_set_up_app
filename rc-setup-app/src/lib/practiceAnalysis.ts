import { lapSeconds } from "./lapTime";
import type { PracticeDetail } from "./liverc";

/** A stored practice session, as the history API returns it. */
export type HistSession = {
  id: string;
  date: string;
  at: string | null;
  laps: number;
  length: string | null;
  fast: string | null;
  avg: string | null;
  className: string | null;
  detail: PracticeDetail | null;
  setupId?: string | null;
};
export type ClassBest = Record<string, Record<string, { fast: string; driver: string }>>; // date → class → best

export type SessionMetrics = {
  id: string;
  date: string;
  at: string | null;
  laps: number;
  best: number; // fastest lap (s)
  top5: number; // average of 5 fastest
  top3: number; // top 3 consecutive (s, total)
  avg: number; // LiveRC average lap
  cleanAvg: number; // average without the opening lap and mistake laps
  consistency: number; // %
  mistakes: number; // laps 20%+ slower than the session median (not counting lap 1)
  firstHalf: number; // clean-lap average, first/second half of the run
  secondHalf: number;
  fastLapNo: number | null;
  classBest: number; // fastest lap in the class that day (s)
  classBestDriver: string | null;
  gap: number; // best − class best
};

export type DayMetrics = {
  date: string;
  sessions: number;
  laps: number;
  best: number;
  top5: number;
  cleanAvg: number;
  consistency: number;
  mistakesPer: number;
  gap: number;
};

export type Insight = { tone: "good" | "bad" | "neutral"; title: string; detail: string };
export type Compare = { label: string; rows: { name: string; recent: number; prev: number; lowerIsBetter: boolean; unit: "s" | "%" | "n" }[] };

export type Analysis = {
  sessions: SessionMetrics[];
  days: DayMetrics[];
  headline: { sessions: number; days: number; laps: number; pb: number; pbDate: string | null; bestTop3: number; consistency: number };
  compare: Compare | null;
  insights: Insight[];
};

const mean = (xs: number[]) => {
  const v = xs.filter(Number.isFinite);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};
const min = (xs: number[]) => {
  const v = xs.filter(Number.isFinite);
  return v.length ? Math.min(...v) : NaN;
};
const median = (xs: number[]) => {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : NaN;
};
const f3 = (n: number) => n.toFixed(3);
const f2 = (n: number) => n.toFixed(2);
const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Least-squares slope of ys over 0..n-1 (per step). */
function slope(ys: number[]) {
  const pts = ys.map((y, i) => [i, y] as const).filter(([, y]) => Number.isFinite(y));
  if (pts.length < 3) return NaN;
  const mx = mean(pts.map((p) => p[0]));
  const my = mean(pts.map((p) => p[1]));
  const num = pts.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0);
  const den = pts.reduce((a, [x]) => a + (x - mx) ** 2, 0);
  return den ? num / den : NaN;
}

export function sessionMetrics(s: HistSession, classBest: ClassBest): SessionMetrics {
  const d = s.detail;
  const laps = (d?.lapList ?? []).filter((l) => !l.invalid).map((l) => ({ n: l.n, t: lapSeconds(l.time) }));
  const med = median(laps.filter((l) => l.n > 1).map((l) => l.t));
  const mistakes = laps.filter((l) => l.n > 1 && l.t > med * 1.2).length;
  const clean = laps.filter((l) => l.n > 1 && l.t <= med * 1.2);
  const sorted = laps.map((l) => l.t).sort((a, b) => a - b);
  const half = Math.floor(clean.length / 2);
  const cb = s.className ? classBest[s.date]?.[s.className] : undefined;
  const best = lapSeconds(s.fast ?? d?.fastest);
  return {
    id: s.id,
    date: s.date,
    at: s.at,
    laps: s.laps || d?.laps || 0,
    best,
    top5: lapSeconds(d?.top5) || (sorted.length >= 5 ? mean(sorted.slice(0, 5)) : NaN),
    top3: lapSeconds(d?.top3),
    avg: lapSeconds(s.avg ?? d?.avg),
    cleanAvg: mean(clean.map((l) => l.t)),
    consistency: d?.consistency ? parseFloat(d.consistency) : NaN,
    mistakes,
    firstHalf: clean.length >= 8 ? mean(clean.slice(0, half).map((l) => l.t)) : NaN,
    secondHalf: clean.length >= 8 ? mean(clean.slice(half).map((l) => l.t)) : NaN,
    fastLapNo: d?.lapList.find((l) => l.fast)?.n ?? null,
    classBest: cb ? lapSeconds(cb.fast) : NaN,
    classBestDriver: cb?.driver ?? null,
    gap: cb ? best - lapSeconds(cb.fast) : NaN,
  };
}

function dayMetrics(ss: SessionMetrics[]): DayMetrics[] {
  const by = new Map<string, SessionMetrics[]>();
  for (const s of ss) by.set(s.date, [...(by.get(s.date) ?? []), s]);
  return [...by.entries()].map(([date, xs]) => ({
    date,
    sessions: xs.length,
    laps: xs.reduce((a, x) => a + x.laps, 0),
    best: min(xs.map((x) => x.best)),
    top5: min(xs.map((x) => x.top5)),
    cleanAvg: mean(xs.map((x) => x.cleanAvg)),
    consistency: mean(xs.map((x) => x.consistency)),
    mistakesPer: mean(xs.map((x) => x.mistakes)),
    gap: min(xs.map((x) => x.gap)),
  }));
}

export function analyze(raw: HistSession[], classBest: ClassBest): Analysis {
  const sessions = raw.map((s) => sessionMetrics(s, classBest));
  const days = dayMetrics(sessions);
  const pbIdx = sessions.reduce((bi, s, i) => (Number.isFinite(s.best) && (bi < 0 || s.best < sessions[bi].best) ? i : bi), -1);
  const headline = {
    sessions: sessions.length,
    days: days.length,
    laps: sessions.reduce((a, s) => a + s.laps, 0),
    pb: pbIdx >= 0 ? sessions[pbIdx].best : NaN,
    pbDate: pbIdx >= 0 ? sessions[pbIdx].date : null,
    bestTop3: min(sessions.map((s) => s.top3)),
    consistency: mean(sessions.map((s) => s.consistency)),
  };

  // Recent vs before: last 3 practice days vs the 3 before; with one day, its later runs vs earlier runs
  let recent: SessionMetrics[] = [];
  let prev: SessionMetrics[] = [];
  let label = "";
  if (days.length >= 2) {
    const k = Math.min(3, Math.floor(days.length / 2));
    const rd = new Set(days.slice(-k).map((d) => d.date));
    const pd = new Set(days.slice(-2 * k, -k).map((d) => d.date));
    recent = sessions.filter((s) => rd.has(s.date));
    prev = sessions.filter((s) => pd.has(s.date));
    label = k === 1 ? `${fmtDate(days[days.length - 1].date)} vs ${fmtDate(days[days.length - 2].date)}` : `Last ${k} practice days vs the ${k} before`;
  } else if (sessions.length >= 4) {
    const h = Math.floor(sessions.length / 2);
    prev = sessions.slice(0, h);
    recent = sessions.slice(h);
    label = "Later runs vs earlier runs (one day)";
  }
  const compare: Compare | null =
    recent.length && prev.length
      ? {
          label,
          rows: [
            { name: "Best lap", recent: min(recent.map((s) => s.best)), prev: min(prev.map((s) => s.best)), lowerIsBetter: true, unit: "s" },
            { name: "Top 5 avg", recent: mean(recent.map((s) => s.top5)), prev: mean(prev.map((s) => s.top5)), lowerIsBetter: true, unit: "s" },
            { name: "Clean-lap avg", recent: mean(recent.map((s) => s.cleanAvg)), prev: mean(prev.map((s) => s.cleanAvg)), lowerIsBetter: true, unit: "s" },
            { name: "Consistency", recent: mean(recent.map((s) => s.consistency)), prev: mean(prev.map((s) => s.consistency)), lowerIsBetter: false, unit: "%" },
            { name: "Mistakes / run", recent: mean(recent.map((s) => s.mistakes)), prev: mean(prev.map((s) => s.mistakes)), lowerIsBetter: true, unit: "n" },
            { name: "Gap to class best", recent: mean(recent.map((s) => s.gap)), prev: mean(prev.map((s) => s.gap)), lowerIsBetter: true, unit: "s" },
          ].filter((r) => Number.isFinite(r.recent) && Number.isFinite(r.prev)) as Compare["rows"],
        }
      : null;

  return { sessions, days, headline, compare, insights: insights(sessions, days, headline, recent, prev) };
}

function insights(
  ss: SessionMetrics[],
  days: DayMetrics[],
  headline: Analysis["headline"],
  recent: SessionMetrics[],
  prev: SessionMetrics[],
): Insight[] {
  const out: Insight[] = [];
  if (ss.length < 2) return out;

  // 1. Pace trend: day to day once there are 3+ practice days (each day's best top-5), else run to run
  const byDay = days.length >= 3;
  const pts = byDay ? days.slice(-8).map((d) => d.top5) : ss.slice(-15).map((s) => (Number.isFinite(s.top5) ? s.top5 : s.best));
  const unit = byDay ? "practice days" : "runs";
  const sl = slope(pts);
  if (Number.isFinite(sl)) {
    const change = sl * (pts.length - 1);
    if (Math.abs(change) >= 0.05)
      out.push({
        tone: change < 0 ? "good" : "bad",
        title: change < 0 ? "Pace is trending faster" : "Pace is trending slower",
        detail: `Across your last ${pts.length} ${unit} your ${byDay ? "best top-5 average of the day" : "top-5 average"} has ${change < 0 ? "dropped" : "risen"} by about ${f2(Math.abs(change))}s.`,
      });
    else
      out.push({ tone: "neutral", title: "Pace is flat", detail: `Your top-5 average has held within ${f2(Math.abs(change))}s across your last ${pts.length} ${unit}.` });
  }

  // 2. Personal best
  const lastDay = days[days.length - 1]?.date;
  if (headline.pbDate && headline.pbDate === lastDay && days.length > 1)
    out.push({ tone: "good", title: "New personal best", detail: `${f3(headline.pb)} on ${fmtDate(headline.pbDate)}, your latest practice day.` });

  // 3. Where the time is: average vs best
  const spread = mean(ss.slice(-10).map((s) => s.avg - s.top5));
  const cleanSpread = mean(ss.slice(-10).map((s) => s.cleanAvg - s.top5));
  if (Number.isFinite(spread) && Number.isFinite(cleanSpread)) {
    if (spread - cleanSpread > 0.3)
      out.push({
        tone: "bad",
        title: "Mistakes cost more than pace",
        detail: `Your average lap is ${f2(spread)}s off your top-5 pace, but only ${f2(cleanSpread)}s once slow laps are removed. Cleaning up the off laps is worth more than finding speed.`,
      });
    else if (cleanSpread > 0.35)
      out.push({
        tone: "neutral",
        title: "Clean laps vary a lot",
        detail: `Even clean laps average ${f2(cleanSpread)}s off your top-5 pace. The car may be hard to drive the same way every lap: look at stability or ease of driving.`,
      });
  }

  // 4. Mistakes trend
  if (recent.length && prev.length) {
    const r = mean(recent.map((s) => s.mistakes));
    const p = mean(prev.map((s) => s.mistakes));
    if (Number.isFinite(r) && Number.isFinite(p) && Math.abs(r - p) >= 0.5)
      out.push({
        tone: r < p ? "good" : "bad",
        title: r < p ? "Fewer mistakes" : "More mistakes",
        detail: `${f2(r)} slow laps per run recently vs ${f2(p)} before (a slow lap is 20%+ off that run's median).`,
      });

    // 5. Consistency trend
    const rc = mean(recent.map((s) => s.consistency));
    const pc = mean(prev.map((s) => s.consistency));
    if (Number.isFinite(rc) && Number.isFinite(pc) && Math.abs(rc - pc) >= 2)
      out.push({
        tone: rc > pc ? "good" : "bad",
        title: rc > pc ? "More consistent" : "Less consistent",
        detail: `Consistency is ${rc.toFixed(1)}% recently vs ${pc.toFixed(1)}% before.`,
      });

    // 6. Gap to the fastest car in class
    const rg = mean(recent.map((s) => s.gap));
    const pg = mean(prev.map((s) => s.gap));
    if (Number.isFinite(rg) && Number.isFinite(pg) && Math.abs(rg - pg) >= 0.05)
      out.push({
        tone: rg < pg ? "good" : "bad",
        title: rg < pg ? "Closing on the class best" : "Falling back from the class best",
        detail: `Your best lap is ${f3(rg)}s off the day's fastest in class recently, vs ${f3(pg)}s before.`,
      });
  }

  // 7. Within a run: warm-up or fade
  const halves = ss.filter((s) => Number.isFinite(s.firstHalf) && Number.isFinite(s.secondHalf));
  if (halves.length >= 3) {
    const diff = mean(halves.map((s) => s.secondHalf - s.firstHalf));
    if (diff <= -0.08)
      out.push({
        tone: "neutral",
        title: "You get faster as a run goes on",
        detail: `Second-half laps average ${f2(-diff)}s quicker than the first half (${halves.length} runs). Early laps are costing you: look at tire prep or warm-up, or the car may need a few laps of heat before it works.`,
      });
    else if (diff >= 0.08)
      out.push({
        tone: "bad",
        title: "You fade late in runs",
        detail: `Second-half laps average ${f2(diff)}s slower than the first half (${halves.length} runs). Tire wear, battery, overheating or focus are the usual suspects.`,
      });
  }

  // 8. When the fast lap comes
  const fl = ss.filter((s) => s.fastLapNo && s.laps).map((s) => s.fastLapNo! / s.laps);
  if (fl.length >= 4) {
    const m = median(fl);
    if (m <= 0.33)
      out.push({ tone: "neutral", title: "Fast laps come early", detail: "Your fastest lap is usually in the first third of a run: the car or tires are best fresh." });
    else if (m >= 0.67)
      out.push({ tone: "neutral", title: "Fast laps come late", detail: "Your fastest lap is usually in the last third of a run: you or the car need time to come in." });
  }

  // 9. First run of the day vs later runs
  const multi = days.filter((d) => d.sessions >= 2).map((d) => ss.filter((s) => s.date === d.date));
  if (multi.length >= 2) {
    const diff = mean(multi.map((xs) => mean(xs.slice(1).map((s) => s.top5)) - xs[0].top5));
    if (Math.abs(diff) >= 0.08)
      out.push({
        tone: "neutral",
        title: diff < 0 ? "Your first run of the day is your slowest" : "Your first run of the day is your best",
        detail:
          diff < 0
            ? `Later runs average ${f2(-diff)}s quicker (top-5) than your first run, across ${multi.length} days. Track grip or your own warm-up is still coming in.`
            : `Later runs average ${f2(diff)}s slower than your first run, across ${multi.length} days. Check whether changes made during the day are helping.`,
      });
  }

  // 10. Short runs
  const short = ss.filter((s) => s.laps > 0 && s.laps < 10).length;
  if (short / ss.length >= 0.5 && ss.length >= 4)
    out.push({
      tone: "neutral",
      title: "Mostly short runs",
      detail: `${short} of ${ss.length} runs were under 10 laps. Longer runs show tire and battery fade and give steadier numbers to compare changes with.`,
    });

  return out;
}

export type SetupStats = {
  setupId: string;
  sessions: number;
  laps: number;
  best: number;
  top5: number;
  cleanAvg: number;
  consistency: number;
  mistakesPer: number;
  gap: number; // average gap to the class best that day (fair across days with different grip)
};
export type SameDayChange = {
  date: string;
  from: string;
  to: string;
  before: { n: number; top5: number; cleanAvg: number; consistency: number };
  after: { n: number; top5: number; cleanAvg: number; consistency: number };
};

/** Results grouped by the setup each session ran on, in the order the setups were first used. */
export function bySetup(ss: SessionMetrics[], setupOf: Record<string, string | null | undefined>) {
  const order: string[] = [];
  const groups = new Map<string, SessionMetrics[]>();
  for (const s of ss) {
    const id = setupOf[s.id];
    if (!id) continue;
    if (!groups.has(id)) (order.push(id), groups.set(id, []));
    groups.get(id)!.push(s);
  }
  const stats: SetupStats[] = order.map((id) => {
    const g = groups.get(id)!;
    return {
      setupId: id,
      sessions: g.length,
      laps: g.reduce((n, x) => n + x.laps, 0),
      best: min(g.map((x) => x.best)),
      top5: mean(g.map((x) => x.top5)),
      cleanAvg: mean(g.map((x) => x.cleanAvg)),
      consistency: mean(g.map((x) => x.consistency)),
      mistakesPer: mean(g.map((x) => x.mistakes)),
      gap: mean(g.map((x) => x.gap)),
    };
  });

  // Changes made between runs on the same day: the cleanest comparison (same track, same grip)
  const sameDay: SameDayChange[] = [];
  const dates = [...new Set(ss.map((s) => s.date))];
  const pack = (g: SessionMetrics[]) => ({ n: g.length, top5: mean(g.map((x) => x.top5)), cleanAvg: mean(g.map((x) => x.cleanAvg)), consistency: mean(g.map((x) => x.consistency)) });
  for (const d of dates) {
    const day = ss.filter((s) => s.date === d && setupOf[s.id]);
    for (let i = 1; i < day.length; i++) {
      const a = setupOf[day[i - 1].id]!, b = setupOf[day[i].id]!;
      if (a === b) continue;
      const before = day.slice(0, i).filter((x) => setupOf[x.id] === a);
      let j = i;
      while (j < day.length && setupOf[day[j].id] === b) j++;
      sameDay.push({ date: d, from: a, to: b, before: pack(before), after: pack(day.slice(i, j)) });
    }
  }
  return { stats, sameDay };
}
