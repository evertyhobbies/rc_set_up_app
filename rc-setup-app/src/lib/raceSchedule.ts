import { fetchEventPage, fetchHeatSheet, fetchRaceResult, type HsRace, type RankingRef } from "./liverc";

/** A race still to run, in the order the track will run it. */
export type QueueRace = {
  key: string; // `${heatSheetId}:${raceNo}`
  round: string;
  raceNo: number;
  className: string;
  heat: string | null;
  lengthSec: number;
};

export type MyRace = {
  key: string;
  tx: string;
  round: string;
  raceNo: number;
  className: string;
  heat: string | null;
  lengthSec: number;
  carNo: string;
  driver: string;
  state: "upcoming" | "done" | "skipped";
  resultId: string | null;
  queueIndex: number | null; // position in `queue` when upcoming
  result: MyResult | null; // for finished races
};

export type MyResult = {
  pos: number;
  of: number;
  lapsTime: string | null;
  fastLap: string | null;
  fastLapNo: number | null;
  consistency: string | null;
};

export type Schedule = {
  fetchedAt: string;
  rounds: string[];
  heatSheets: { id: string; name: string }[]; // in LiveRC's list order (latest round first)
  rankings: RankingRef[]; // Overall Results & Rankings pages, in LiveRC's order
  lastCompletedAt: string | null; // track-local wall clock "YYYY-MM-DDTHH:MM"
  lastCompletedName: string | null;
  queue: QueueRace[];
  mine: MyRace[];
};

const DEFAULT_LEN = 300;

/**
 * Read the event's heat sheets and work out which races are still to run and
 * which of them are the racer's (by transponder). A race left "Not Yet Run" while
 * a later race has finished is treated as skipped (it's usually re-run later).
 */
export async function buildSchedule(slug: string, eventId: string, txs: string[]): Promise<Schedule> {
  const page = await fetchEventPage(slug, eventId);
  const sheets = await Promise.all(
    page.heatSheets.slice(0, 16).map(async (h) => ({ ref: h, races: await fetchHeatSheet(slug, h.id).catch(() => [] as HsRace[]) })),
  );

  // Flatten in running order
  const flat = sheets.flatMap(({ ref, races }) =>
    [...races].sort((a, b) => a.raceNo - b.raceNo).map((r) => ({ ref, r, key: `${ref.id}:${r.raceNo}` })),
  );
  let lastDone = -1;
  flat.forEach((f, i) => {
    if (f.r.status === "complete") lastDone = i;
  });

  const queue: QueueRace[] = [];
  const queueIdx = new Map<string, number>();
  flat.forEach((f, i) => {
    if (f.r.status !== "complete" && i > lastDone) {
      queueIdx.set(f.key, queue.length);
      queue.push({
        key: f.key,
        round: f.ref.name,
        raceNo: f.r.raceNo,
        className: f.r.className,
        heat: f.r.heat,
        lengthSec: f.r.lengthSec ?? DEFAULT_LEN,
      });
    }
  });

  const want = new Set(txs);
  const mine: MyRace[] = [];
  for (const f of flat) {
    for (const d of f.r.drivers) {
      if (!want.has(d.transponder)) continue;
      const qi = queueIdx.get(f.key) ?? null;
      mine.push({
        key: f.key,
        tx: d.transponder,
        round: f.ref.name,
        raceNo: f.r.raceNo,
        className: f.r.className,
        heat: f.r.heat,
        lengthSec: f.r.lengthSec ?? DEFAULT_LEN,
        carNo: d.carNo,
        driver: d.driver,
        state: f.r.status === "complete" ? "done" : qi !== null ? "upcoming" : "skipped",
        resultId: f.r.resultId,
        queueIndex: qi,
        result: null,
      });
    }
  }

  // Finishing place and lap stats for my finished races (car # is per race, so match on it, then on name)
  const ids = [...new Set(mine.filter((m) => m.state === "done" && m.resultId).map((m) => m.resultId!))];
  const results = new Map(
    await Promise.all(ids.map(async (id) => [id, await fetchRaceResult(slug, id).catch(() => null)] as const)),
  );
  for (const m of mine) {
    const res = m.resultId ? results.get(m.resultId) : null;
    if (!res) continue;
    const row =
      res.rows.find((r) => r.carNo && r.carNo === m.carNo) ??
      res.rows.find((r) => r.driver.toUpperCase() === m.driver.toUpperCase());
    if (row)
      m.result = {
        pos: row.pos,
        of: res.entrants,
        lapsTime: row.lapsTime,
        fastLap: row.fastLap,
        fastLapNo: row.fastLapNo,
        consistency: row.consistency,
      };
  }

  const latest = page.completed.filter((c) => c.at).sort((a, b) => (a.at! < b.at! ? 1 : -1))[0];
  return {
    fetchedAt: new Date().toISOString(),
    rounds: page.heatSheets.map((h) => h.name),
    rankings: page.rankings,
    heatSheets: [...page.heatSheets].sort((a, b) => a.listIdx - b.listIdx).map((h) => ({ id: h.id, name: h.name })),
    lastCompletedAt: latest?.at ?? null,
    lastCompletedName: latest?.name ?? null,
    queue,
    mine,
  };
}

/**
 * Estimated start time (ms) of each queued race. Track wall-clock times are read as
 * the device's local time (you're at the track). If nothing has finished in the last
 * 45 minutes, racing is treated as paused and times count from now.
 */
export function estimateStarts(s: Pick<Schedule, "queue" | "lastCompletedAt">, turnaroundSec: number, now: number) {
  const turn = turnaroundSec * 1000;
  const last = s.lastCompletedAt ? new Date(s.lastCompletedAt).getTime() : NaN;
  const len0 = (s.queue[0]?.lengthSec ?? DEFAULT_LEN) * 1000;
  const live = Number.isFinite(last) && now - last < 45 * 60 * 1000 && now >= last - 5 * 60 * 1000;
  // Running: next race starts a turnaround after the last finish; if that's overdue, assume it ends no earlier than now
  const base = live ? Math.max(last + turn, now - len0) : now;
  const starts: number[] = [];
  let t = base;
  for (const q of s.queue) {
    starts.push(t);
    t += q.lengthSec * 1000 + turn;
  }
  return { starts, paused: !live };
}
