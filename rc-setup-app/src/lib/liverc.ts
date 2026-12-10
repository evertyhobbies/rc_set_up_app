/**
 * Reads public LiveRC pages (live.liverc.com and <track>.liverc.com) on the server.
 * LiveRC has no public API, so these parse the HTML. Parsers are pure functions
 * (exported for testing); the fetchers cache briefly so the app stays light on LiveRC.
 */

export type Track = {
  slug: string; // "dollarhobbyz" → https://dollarhobbyz.liverc.com/
  name: string;
  event: string | null; // current/last event name shown on the track list
  ago: string | null; // "1 minute ago", "Yesterday"…
  activity: "racing" | "practice" | null; // right now, per the LiveRC track list
  video: boolean;
};

export type LrEvent = { id: string; name: string; date: string | null; entries: number; drivers: number };

export type Entry = { className: string; carNo: string; driver: string; transponder: string };

const UA = { "User-Agent": "Mozilla/5.0 (RC Setup Sheets; racer dashboard)" };

export function isSlug(s: string) {
  return /^[a-z0-9][a-z0-9-]{0,62}$/i.test(s);
}

/** Accepts "dollarhobbyz", "dollarhobbyz.liverc.com" or a full LiveRC link. */
export function slugFrom(input: string): string | null {
  const s = input.trim().toLowerCase();
  const m = s.match(/(?:https?:\/\/)?([a-z0-9-]+)\.liverc\.com/);
  const slug = m ? m[1] : s;
  return isSlug(slug) && slug !== "live" && slug !== "www" ? slug : null;
}

export function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function text(html: string) {
  return decode(html.replace(/<(span|div) class="hidden">[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Parsers

/** live.liverc.com: one <tr class="clickable-row"> per track. */
export function parseTracks(html: string): Track[] {
  const out: Track[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<tr[^>]*clickable-row[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row = m[1];
    const link = row.match(/href="(?:https?:)?\/\/([a-z0-9-]+)\.liverc\.com\/?"[^>]*>\s*<strong>([\s\S]*?)<\/strong>/i);
    if (!link) continue;
    const slug = link[1].toLowerCase();
    if (seen.has(slug)) continue;
    seen.add(slug);
    const ev = row.match(/class="indent"[^>]*>\s*<small>([\s\S]*?)<\/small>/);
    const ago = row.match(/<small><small>([\s\S]*?)<\/small><\/small>/);
    const status = row.match(/\bstatus_(\d+)\b/);
    const video = row.match(/\bstatus_video_(\d+)\b/);
    out.push({
      slug,
      name: text(link[2]),
      event: ev ? text(ev[1]) || null : null,
      ago: ago ? text(ago[1]) || null : null,
      activity: status?.[1] === "2" ? "racing" : status?.[1] === "1" ? "practice" : null,
      video: !!video && video[1] !== "0",
    });
  }
  return out;
}

/** <track>.liverc.com/events/: a table row per event, newest first. */
export function parseEvents(html: string): LrEvent[] {
  const out: LrEvent[] = [];
  for (const m of html.matchAll(/<tr[^>]*>\s*<td>\s*<a href="[^"]*view_event(?:&amp;|&)id=(\d+)"[^>]*>([\s\S]*?)<\/a>\s*<\/td>([\s\S]*?)<\/tr>/g)) {
    const cells = [...m[3].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    const iso = cells[0]?.match(/(\d{4}-\d{2}-\d{2})/);
    out.push({
      id: m[1],
      name: text(m[2]),
      date: iso ? iso[1] : null,
      entries: Number(text(cells[1] ?? "")) || 0,
      drivers: Number(text(cells[2] ?? "")) || 0,
    });
  }
  return out;
}

/** Entry list: one table per class (class_header), rows of car # / driver / transponder. */
export function parseEntryList(html: string): Entry[] {
  const out: Entry[] = [];
  const parts = html.split(/<div class="class_header">/).slice(1);
  for (const part of parts) {
    const className = text(part.slice(0, part.indexOf("</div>")));
    const body = part.match(/<tbody>([\s\S]*?)<\/tbody>/);
    if (!body) continue;
    for (const r of body[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cells = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]));
      if (cells.length < 3) continue;
      out.push({ className, carNo: cells[0], driver: cells[1], transponder: cells[2].replace(/\D/g, "") });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fetchers

async function get(url: string, revalidate: number) {
  const res = await fetch(url, { headers: UA, next: { revalidate } });
  if (!res.ok) throw new Error(`LiveRC answered ${res.status} for ${new URL(url).host}`);
  return res.text();
}

export async function fetchTracks() {
  return parseTracks(await get("https://live.liverc.com/", 300));
}

export async function fetchEvents(slug: string) {
  if (!isSlug(slug)) throw new Error("Bad track");
  return parseEvents(await get(`https://${slug}.liverc.com/events/`, 120));
}

export async function fetchEntryList(slug: string, eventId: string) {
  if (!isSlug(slug) || !/^\d+$/.test(eventId)) throw new Error("Bad track or event");
  return parseEntryList(await get(`https://${slug}.liverc.com/results/?p=view_entry_list&id=${eventId}`, 60));
}

export function trackUrl(slug: string, path = "") {
  return `https://${slug}.liverc.com/${path}`;
}

// ---------------------------------------------------------------------------
// Race day: event page (heat sheets + completed races) and heat sheets

export type HeatSheetRef = { id: string; name: string; order: number; listIdx: number }; // listIdx: position as LiveRC lists it
export type Completed = { id: string; raceNo: number | null; name: string; at: string | null }; // id: race result id; at: local wall clock "YYYY-MM-DDTHH:MM"
export type HsDriver = { pos: string; carNo: string; driver: string; transponder: string; seed: string | null; seedResult: string | null };
export type HsRace = {
  raceNo: number;
  className: string;
  heat: string | null; // "Heat 1/3", "A-Main", "A2-Main"…
  lengthSec: number | null;
  status: "complete" | "pending" | "other";
  statusText: string;
  resultId: string | null;
  color: string | null; // LiveRC's race-number badge colour
  drivers: HsDriver[];
};

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "Dec 6, 2026 at 1:53pm" → "2026-12-06T13:53" (the track's local time). */
export function wallClock(s: string): string | null {
  const m = s.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})\s+at\s+(\d{1,2}):(\d{2})\s*([ap])m/i);
  if (!m) return null;
  const mo = MONTHS[m[1].toLowerCase()];
  if (!mo) return null;
  let h = Number(m[4]) % 12;
  if (m[6].toLowerCase() === "p") h += 12;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${m[3]}-${p(mo)}-${p(Number(m[2]))}T${p(h)}:${m[5]}`;
}

/** Order rounds as they're run: qualifier/practice rounds by number, then mains. */
function roundOrder(name: string, idx: number) {
  if (/main/i.test(name)) return 1000 + idx;
  const n = name.match(/round\s*(\d+)/i);
  return n ? Number(n[1]) : 500 - idx;
}

export type RankingRef = { label: string; p: string; id: string; o: string | null };
export const RANKING_PAGES = ["event_overall_ranking", "view_points", "view_round_ranking", "view_multi_main_result"];

export function parseEventPage(html: string): { heatSheets: HeatSheetRef[]; completed: Completed[]; rankings: RankingRef[] } {
  const heatSheets: HeatSheetRef[] = [];
  let i = 0;
  for (const m of html.matchAll(/view_heat_sheet(?:&amp;|&)id=(\d+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const name = text(m[2]);
    heatSheets.push({ id: m[1], name, order: roundOrder(name, i), listIdx: i });
    i++;
  }
  heatSheets.sort((a, b) => a.order - b.order);
  const completed: Completed[] = [];
  for (const m of html.matchAll(/view_race_result(?:&amp;|&)id=(\d+)"[^>]*>([\s\S]*?)<\/a>\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
    const name = text(m[2]);
    const no = name.match(/^Race\s+(\d+)/i);
    completed.push({ id: m[1], raceNo: no ? Number(no[1]) : null, name, at: wallClock(text(m[3])) });
  }
  const rankings: RankingRef[] = [];
  for (const m of html.matchAll(/href="[^"]*\?p=([a-z_]+)(?:&amp;|&)id=(\d+)(?:(?:&amp;|&)o=([a-z_]+))?"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (!RANKING_PAGES.includes(m[1]) || rankings.some((r) => r.p === m[1] && r.id === m[2] && r.o === (m[3] ?? null))) continue;
    rankings.push({ p: m[1], id: m[2], o: m[3] ?? null, label: text(m[4]) });
  }
  return { heatSheets, completed, rankings };
}

function lengthSec(s: string): number | null {
  const m = s.match(/(\d+):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function parseHeatSheet(html: string): HsRace[] {
  const races: HsRace[] = [];
  for (const block of html.split(/<div class="race_num"/).slice(1)) {
    const no = block.match(/^[^>]*>\s*(\d+)\s*</);
    const header = block.match(/class="class_header">([\s\S]*?)<\/span>/);
    if (!no || !header) continue;
    const full = text(header[1]);
    let className = full;
    let heat: string | null = null;
    const h = full.match(/^(.*?)\s*\(((?:Heat|Group|Flight)[^)]*)\)\s*$/i) ?? full.match(/^(.*?)\s+([A-Z]\d*-Main)\s*$/);
    if (h) {
      className = h[1].trim();
      heat = h[2].trim();
    }
    const len = block.match(/class="race_length">([\s\S]*?)<\/span>/);
    const st = block.match(/class="race_status">([\s\S]*?)<\/span>\s*<\/div>/) ?? block.match(/class="race_status">([\s\S]*?)<\/span>/);
    const statusText = st ? text(st[1]).replace(/^Status:\s*/i, "").replace(/\s*\(\s*View Results\s*\)\s*/i, "") : "";
    const result = block.match(/view_race_result(?:&amp;|&)id=(\d+)/);
    const drivers: HsDriver[] = [];
    for (const r of block.matchAll(/<tr>\s*<td>([^<]*)<\/td>\s*<td>\s*<span class="car_num">([^<]*)<\/span>([\s\S]*?)<\/td>([\s\S]*?)<\/tr>/g)) {
      const cells = [...r[4].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]));
      const ti = cells.findIndex((c) => /^\d{5,10}$/.test(c.replace(/\s/g, "")));
      drivers.push({
        pos: text(r[1]),
        carNo: text(r[2]),
        driver: text(r[3]),
        transponder: ti >= 0 ? cells[ti].replace(/\D/g, "") : "",
        seed: ti >= 0 ? cells[ti + 1] || null : null,
        seedResult: ti >= 0 ? cells[ti + 2] || null : null,
      });
    }
    races.push({
      raceNo: Number(no[1]),
      className,
      heat,
      lengthSec: len ? lengthSec(text(len[1])) : null,
      status: /complete/i.test(statusText) ? "complete" : /not yet run/i.test(statusText) ? "pending" : "other",
      statusText,
      resultId: result ? result[1] : null,
      color: block.match(/^[^>]*background:\s*(#[0-9a-f]{3,8})/i)?.[1] ?? null,
      drivers,
    });
  }
  return races;
}

export async function fetchEventPage(slug: string, eventId: string) {
  if (!isSlug(slug) || !/^\d+$/.test(eventId)) throw new Error("Bad track or event");
  return parseEventPage(await get(`https://${slug}.liverc.com/results/?p=view_event&id=${eventId}`, 15));
}

export async function fetchHeatSheet(slug: string, id: string) {
  if (!isSlug(slug) || !/^\d+$/.test(id)) throw new Error("Bad heat sheet");
  return parseHeatSheet(await get(`https://${slug}.liverc.com/results/?p=view_heat_sheet&id=${id}`, 15));
}

// ---------------------------------------------------------------------------
// Race result: finishing order with lap stats

export type ResultRow = {
  pos: number;
  carNo: string;
  driver: string;
  lapsTime: string | null; // "57/8:07.379"
  fastLap: string | null; // "8.227"
  fastLapNo: number | null; // lap it was set on
  avgLap: string | null;
  consistency: string | null; // "94.12%"
};

export function parseRaceResult(html: string): { rows: ResultRow[]; entrants: number } {
  const tbody = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
  if (!tbody) return { rows: [], entrants: 0 };
  // Column names from the header row that starts with "Pos"
  const ths = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]).toLowerCase());
  const start = ths.indexOf("pos");
  const cols = start >= 0 ? ths.slice(start, ths.indexOf("pos", start + 1) > 0 ? ths.indexOf("pos", start + 1) : undefined) : [];
  const col = (re: RegExp) => cols.findIndex((c) => re.test(c));
  const iLaps = col(/laps\/time/);
  const iFast = col(/^fastest lap/);
  const iAvg = col(/^avg lap/);
  const iCons = col(/consistency/);
  const rows: ResultRow[] = [];
  for (const r of tbody[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const raw = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    if (raw.length < 3) continue;
    const car = raw[1].match(/class="car_num">([^<]*)</);
    const name = raw[1].match(/class="driver_name">([\s\S]*?)<\/span>/);
    const cell = (i: number) => (i >= 0 && raw[i] !== undefined ? text(raw[i]) || null : null);
    const fast = iFast >= 0 ? raw[iFast]?.match(/^\s*([\d:.]+)\s*(?:<sup>(\d+)<\/sup>)?/) : null;
    rows.push({
      pos: Number(text(raw[0])) || rows.length + 1,
      carNo: car ? text(car[1]) : "",
      driver: name ? text(name[1]) : text(raw[1]).replace(/View Laps/i, "").trim(),
      lapsTime: cell(iLaps),
      fastLap: fast ? fast[1] : null,
      fastLapNo: fast?.[2] ? Number(fast[2]) : null,
      avgLap: cell(iAvg),
      consistency: cell(iCons),
    });
  }
  return { rows, entrants: rows.length };
}

/** Every driver's lap stats in a race result (LiveRC's racerLaps script): what "View Laps" shows. */
export type RacerStat = {
  driver: string;
  fast: string | null;
  avg: string | null;
  top5: string | null;
  top3: string | null; // best 3 consecutive (total)
  consistency: string | null; // "97.107"
  laps: number;
};

export function parseRacerLaps(html: string): RacerStat[] {
  const out: RacerStat[] = [];
  const chunks = html.split(/racerLaps\[\d+\]\s*=\s*\{/).slice(1);
  for (const chunk of chunks) {
    const lapsAt = chunk.search(/'laps'\s*:/);
    const head = lapsAt >= 0 ? chunk.slice(0, lapsAt) : chunk.slice(0, 2000);
    const body = lapsAt >= 0 ? chunk.slice(lapsAt).split(/<\/script>/)[0] : "";
    const val = (k: string) => {
      const v = head.match(new RegExp(`'${k}'\\s*:\\s*'([^']*)'`))?.[1]?.trim();
      return v && v !== "0" ? v : null;
    };
    const driver = val("driverName");
    if (!driver) continue;
    const laps = [...body.matchAll(/'lapNum'\s*:\s*'(\d+)'/g)].filter((x) => x[1] !== "0").length;
    out.push({ driver, fast: val("fastLap"), avg: val("avgLap"), top5: val("avgTop5"), top3: val("top3Consecutive"), consistency: val("consistency"), laps });
  }
  return out;
}

/** A finished race's per-driver lap stats (cached: results don't change). */
export async function fetchRaceStats(slug: string, id: string) {
  if (!isSlug(slug) || !/^\d+$/.test(id)) throw new Error("Bad race result");
  return parseRacerLaps(await get(`https://${slug}.liverc.com/results/?p=view_race_result&id=${id}`, 600));
}

export async function fetchRaceResult(slug: string, id: string) {
  if (!isSlug(slug) || !/^\d+$/.test(id)) throw new Error("Bad race result");
  // Finished results don't change, so these can be cached for a while
  return parseRaceResult(await get(`https://${slug}.liverc.com/results/?p=view_race_result&id=${id}`, 600));
}

// ---------------------------------------------------------------------------
// Overall results & rankings pages: one table per class, read generically

export type StandingsCell = { text: string; bold: boolean; resultId: string | null };
export type StandingsTable = { title: string; note: string | null; columns: string[]; rows: StandingsCell[][] };

export function parseStandings(html: string): StandingsTable[] {
  const out: StandingsTable[] = [];
  for (const t of html.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const table = t[0];
    const thead = table.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "";
    const headRows = [...thead.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((c) => c[1]));
    if (!headRows.length) continue;
    const columns = headRows[headRows.length - 1].map((c) => text(c));
    if (!columns.some((c) => /driver/i.test(c))) continue;
    let title = "";
    let note: string | null = null;
    if (headRows.length > 1) {
      const first = headRows[0].join(" ");
      const h = first.match(/<(div|span)[^>]*class="class_header"[^>]*>([\s\S]*?)<\/\1>/);
      title = h ? text(h[2]) : "";
      const rest = text(h ? first.replace(h[0], "") : first);
      note = rest || null;
    }
    const body = table.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? "";
    const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((r) =>
        [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => ({
          text: text(c[1]),
          bold: /<b>|<strong>/.test(c[1]),
          resultId: c[1].match(/view_race_result(?:&amp;|&)id=(\d+)/)?.[1] ?? null,
        })),
      )
      .filter((r) => r.length > 1);
    // Drop columns that are empty in every row (Brand, Country…)
    const keep = columns.map((_, i) => rows.some((r) => r[i]?.text));
    out.push({
      title,
      note,
      columns: columns.filter((_, i) => keep[i]),
      rows: rows.map((r) => r.filter((_, i) => keep[i])),
    });
  }
  return out;
}

export async function fetchStandings(slug: string, p: string, id: string, o: string | null) {
  if (!isSlug(slug) || !RANKING_PAGES.includes(p) || !/^\d+$/.test(id) || (o && !/^[a-z_]+$/.test(o))) throw new Error("Bad page");
  return parseStandings(await get(`https://${slug}.liverc.com/results/?p=${p}&id=${id}${o ? `&o=${o}` : ""}`, 30));
}

// ---------------------------------------------------------------------------
// Open practice: <track>.liverc.com/practice/

export type PracticeDate = { date: string; label: string; sessions: number };
export type PracticeMonth = { value: string; label: string }; // "2026-12", "December 2026"
export type PracticeSession = {
  id: string;
  driver: string;
  className: string;
  transponder: string;
  at: string | null; // local wall clock "YYYY-MM-DDTHH:MM:SS"
  timeLabel: string;
  laps: number;
  length: string | null; // "6:35"
  fast: string | null;
  avg: string | null;
};
export type PracticeLap = { n: number; time: string; fast: boolean; invalid: boolean };
export type PracticeDetail = {
  id: string;
  start: string | null;
  end: string | null;
  length: string | null;
  laps: number | null;
  fastest: string | null;
  top3: string | null;
  avg: string | null;
  top5: string | null;
  top10: string | null;
  top15: string | null;
  stdDev: string | null;
  consistency: string | null;
  validRange: string | null;
  lapList: PracticeLap[];
};

export function parsePracticeDates(html: string): { month: string | null; months: PracticeMonth[]; dates: PracticeDate[] } {
  const months: PracticeMonth[] = [];
  const sel = html.match(/<select[^>]*available_session_months[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? "";
  let month: string | null = null;
  for (const m of sel.matchAll(/<option([^>]*)value="(\d{4}-\d{2})"[^>]*>([^<]*)/g)) {
    months.push({ value: m[2], label: text(m[3]) });
    if (/selected/.test(m[1])) month = m[2];
  }
  const dates: PracticeDate[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<tr>\s*<td><a href="[^"]*session_list(?:&amp;|&)d=(\d{4}-\d{2}-\d{2})"[^>]*>([\s\S]*?)<\/a><\/td>\s*<td>([\s\S]*?)<\/td>/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    dates.push({ date: m[1], label: text(m[2]), sessions: Number(text(m[3])) || 0 });
  }
  return { month: month ?? dates[0]?.date.slice(0, 7) ?? null, months, dates };
}

export function parsePracticeSessions(html: string): PracticeSession[] {
  const out: PracticeSession[] = [];
  const seen = new Set<string>();
  for (const r of html.matchAll(/<tr[^>]*>\s*<td>\s*<a href="[^"]*view_session(?:&amp;|&)id=(\d+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)<\/tr>/g)) {
    if (seen.has(r[1])) continue;
    seen.add(r[1]);
    const rest = r[3];
    const small = text(rest.match(/<small>([\s\S]*?)<\/small>/)?.[1] ?? "");
    const tx = small.match(/\((\d{5,10})\)\s*$/);
    const cells = [...rest.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    const when = cells[0]?.match(/class="hidden">\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/);
    const lapsLen = cells[1] ? cells[1].split(/<br\s*\/?>/i).map((x) => text(x)) : [];
    const fa = cells[2] ? text(cells[2]) : "";
    out.push({
      id: r[1],
      driver: text(r[2]),
      className: tx ? small.slice(0, tx.index).trim() : small,
      transponder: tx ? tx[1] : "",
      at: when ? `${when[1]}T${when[2]}` : null,
      timeLabel: cells[0] ? text(cells[0]) : "",
      laps: Number(lapsLen[0]) || 0,
      length: lapsLen[1] || null,
      fast: fa.match(/Fast:\s*([\d:.]+)/)?.[1] ?? null,
      avg: fa.match(/Avg:\s*([\d:.]+)/)?.[1] ?? null,
    });
  }
  return out;
}

export function parsePracticeDetail(id: string, html: string): PracticeDetail {
  const kv = new Map<string, string>();
  const table = html.match(/<table[\s\S]*?<\/table>/)?.[0] ?? "";
  for (const m of table.matchAll(/<tr[^>]*>\s*<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) kv.set(text(m[1]).toLowerCase(), text(m[2]));
  const t = kv.get("session time") ?? "";
  const av = kv.get("averages") ?? "";
  const pick = (re: RegExp, s: string) => s.match(re)?.[1] ?? null;
  const lapList: PracticeLap[] = [];
  const list = html.match(/class="laps_list[^"]*">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/)?.[1] ?? html;
  for (const m of list.matchAll(/<span([^>]*)>\s*Lap\s+(\d+):\s*([\d:.]+)\s*<\/span>/g)) {
    lapList.push({ n: Number(m[2]), time: m[3], fast: /fast_lap/.test(m[1]), invalid: /invalid/.test(m[1]) });
  }
  return {
    id,
    start: pick(/Start:\s*([\d:]+\s*[ap]m)/i, t),
    end: pick(/End:\s*([\d:]+\s*[ap]m)/i, t),
    length: pick(/Length of Session:\s*([\d:]+)/i, t),
    laps: Number(kv.get("num laps")) || null,
    fastest: kv.get("fastest lap") || null,
    top3: kv.get("top 3 consec") || null,
    avg: pick(/Avg:\s*([\d.:]+)/, av),
    top5: pick(/Top 5:\s*([\d.:]+)/, av),
    top10: pick(/Top 10:\s*([\d.:]+)/, av),
    top15: pick(/Top 15:\s*([\d.:]+)/, av),
    stdDev: pick(/Std Deviation:\s*([\d.:]+)/, av),
    consistency: pick(/Consistency:\s*([\d.]+%)/, av),
    validRange: kv.get("valid lap range")?.replace(/\s*\(.*$/, "") ?? null,
    lapList,
  };
}

export async function fetchPracticeDates(slug: string, month: string | null) {
  if (!isSlug(slug) || (month && !/^\d{4}-\d{2}$/.test(month))) throw new Error("Bad track or month");
  return parsePracticeDates(await get(`https://${slug}.liverc.com/practice/${month ? `?p=calendar&d=${month}` : ""}`, 60));
}

export async function fetchPracticeSessions(slug: string, date: string, today: boolean) {
  if (!isSlug(slug) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Bad track or date");
  return parsePracticeSessions(await get(`https://${slug}.liverc.com/practice/?p=session_list&d=${date}`, today ? 20 : 300));
}

export async function fetchPracticeDetail(slug: string, id: string) {
  if (!isSlug(slug) || !/^\d+$/.test(id)) throw new Error("Bad session");
  return parsePracticeDetail(id, await get(`https://${slug}.liverc.com/practice/?p=view_session&id=${id}`, 600));
}
