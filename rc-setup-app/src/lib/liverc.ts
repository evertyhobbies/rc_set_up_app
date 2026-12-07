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
  return decode(html.replace(/<span class="hidden">[\s\S]*?<\/span>/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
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
