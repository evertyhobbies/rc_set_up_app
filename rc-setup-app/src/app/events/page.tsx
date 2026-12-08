import Link from "next/link";
import { sql } from "drizzle-orm";
import { currentUserId } from "@/lib/currentUser";
import { getRacerSettings } from "@/lib/racer";
import { rows } from "@/lib/rows";
import { listLogbook } from "@/lib/logbook";

export const dynamic = "force-dynamic";

type Version = { id: string; model_id: string; car: string; version_no: number; name: string; track: string | null; day: string };
type Practice = { day: string; runs: number; laps: number; best: string | null };

const fmt = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/**
 * Events: the race event the dashboard follows, and your days at the track — the
 * setup versions you saved for an event and the practice you ran — newest first.
 */
export default async function EventsPage() {
  const userId = await currentUserId();
  const s = await getRacerSettings();
  const versions = await rows<Version>(sql`
    SELECT s.id, m.id AS model_id, m.manufacturer || ' ' || m.name AS car, s.version_no, s.name, s.track,
           to_char(coalesce(s.event_date, s.created_at), 'YYYY-MM-DD') AS day
      FROM setups s JOIN car_models m ON m.id = s.car_model_id
     WHERE s.user_id = ${userId} AND s.version_no IS NOT NULL
     ORDER BY day DESC, s.version_no DESC`);
  const practice = s.trackSlug
    ? await rows<Practice>(sql`
        SELECT p.date AS day, count(*)::int AS runs, sum(p.laps)::int AS laps,
               (array_agg(p.fast ORDER BY CASE WHEN p.fast ~ '^[0-9]+(\.[0-9]+)?$' THEN p.fast::numeric END NULLS LAST))[1] AS best
          FROM practice_sessions p
         WHERE p.track_slug = ${s.trackSlug} AND p.kind = 'practice'
           AND p.transponder IN (SELECT t.number FROM transponders t WHERE t.user_id = ${userId})
         GROUP BY p.date ORDER BY p.date DESC LIMIT 60`)
    : [];

  const logbook = await listLogbook(userId);
  const days = [...new Set([...versions.map((v) => v.day), ...practice.map((p) => p.day)])].sort().reverse();

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8">
      <h1 className="text-3xl font-semibold tracking-tight text-ink-primary">Events</h1>
      <p className="mb-6 mt-1 text-sm text-ink-secondary">Your race event and your days at the track.</p>

      <section className="mb-6 rounded-xl border border-line bg-surface-1 p-5">
        <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">Following on the dashboard</div>
        {s.trackSlug ? (
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-lg font-medium text-ink-primary">{s.eventName ?? "No event picked"}</div>
              <div className="truncate text-sm text-ink-secondary">
                {s.trackName}
                {s.eventDate ? ` · ${fmt(s.eventDate)}` : ""}
              </div>
            </div>
            <div className="flex gap-2">
              <Link href="/racer" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface-0 hover:brightness-110">
                Open dashboard
              </Link>
              <Link href="/racer/settings" className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40">
                Change event
              </Link>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-secondary">
            No track picked yet. <Link href="/racer/settings" className="text-accent">Pick your LiveRC track and event</Link>.
          </p>
        )}
      </section>

      <h2 className="mb-2 px-1 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">Logbook</h2>
      {logbook.length === 0 ? (
        <div className="mb-6 rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-secondary">
          Nothing saved yet. After an event or a practice day, use <span className="text-ink-primary">Save to logbook</span> on the dashboard to keep its
          results, cars, setups, prep and feedback.
        </div>
      ) : (
        <div className="mb-6 overflow-hidden rounded-xl border border-line bg-surface-1">
          {logbook.map((e) => {
            const sm = e.summary as {
              runs?: number;
              cars?: string[];
              bestFinish?: { pos: number; of: number; label: string } | null;
              bestLap?: string | null;
              avgRating?: number | null;
              byCar?: { car: string | null; bestFinish?: { pos: number; of: number } | null; bestLap?: string | null; avgRating?: number | null }[];
            };
            return (
              <Link
                key={e.id}
                href={`/events/log/${e.id}`}
                className="flex flex-col gap-1 border-b border-line px-5 py-3 last:border-0 hover:bg-surface-2/50 sm:flex-row sm:items-center sm:gap-4"
              >
                <div className="w-44 shrink-0 text-sm text-ink-secondary">{fmt(e.date)}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-ink-primary">
                    <span
                      className={`mr-2 rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${e.kind === "race" ? "bg-warn/80 text-surface-0" : "border border-accent/40 text-accent"}`}
                    >
                      {e.kind}
                    </span>
                    {e.name}
                  </div>
                  <div className="truncate text-xs text-ink-muted">
                    {[e.trackName, sm.cars?.join(", "), `${sm.runs ?? 0} run${sm.runs === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="shrink-0 space-y-0.5 font-mono text-xs text-ink-secondary">
                  {(sm.byCar?.length ? sm.byCar : [{ car: null, ...sm }]).map((c, i) => (
                    <div key={i} className="flex flex-wrap justify-end gap-3">
                      {c.car && sm.byCar && sm.byCar.length > 1 && <span className="font-sans text-ink-muted">{c.car}</span>}
                      {c.bestFinish && (
                        <span>
                          best <span className="text-ink-primary">P{c.bestFinish.pos}</span>/{c.bestFinish.of}
                        </span>
                      )}
                      {c.bestLap && (
                        <span>
                          fast <span className="text-ink-primary">{c.bestLap}</span>
                        </span>
                      )}
                      {c.avgRating != null && (
                        <span>
                          feel <span className="text-ink-primary">{c.avgRating}</span>/10
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <h2 className="mb-2 px-1 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">Your days at the track</h2>
      {days.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-secondary">
          Nothing yet. Save a setup version for an event, or sync your practice in Analysis.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface-1">
          {days.map((d) => {
            const vs = versions.filter((v) => v.day === d);
            const p = practice.find((x) => x.day === d);
            return (
              <div key={d} className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-0 sm:flex-row sm:items-start">
                <div className="w-44 shrink-0 text-sm font-medium text-ink-primary">{fmt(d)}</div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  {vs.map((v) => (
                    <Link key={v.id} href={`/models/${v.model_id}/setups/${v.id}`} className="block truncate text-sm text-ink-secondary hover:text-accent">
                      <span className="mr-2 rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-primary">v{v.version_no}</span>
                      {v.name}
                      {v.track ? ` · ${v.track}` : ""}
                      <span className="text-ink-muted"> · {v.car}</span>
                    </Link>
                  ))}
                  {p && (
                    <Link href="/analysis" className="block text-sm text-ink-secondary hover:text-accent">
                      <span className="mr-2 rounded border border-accent/40 px-1.5 py-0.5 font-mono text-[11px] text-accent">practice</span>
                      {p.runs} run{p.runs === 1 ? "" : "s"} · {p.laps} laps{p.best ? ` · best ${p.best}` : ""}
                      <span className="text-ink-muted"> · {s.trackName}</span>
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
