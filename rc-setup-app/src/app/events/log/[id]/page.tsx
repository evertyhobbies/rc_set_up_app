import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUserId } from "@/lib/currentUser";
import { getLogbookEntry, type LogResult } from "@/lib/logbook";
import { setupChanges } from "@/lib/practicePins";
import { BALANCE, FEEL, balanceWords, type Feedback } from "@/lib/feedback";
import { prepSummary, type Prep } from "@/lib/prep";
import { lapSeconds } from "@/lib/lapTime";
import { isUuid } from "@/lib/rows";
import { PageHeader } from "@/components/PageHeader";
import { LogbookHeader } from "@/components/LogbookHeader";

export const dynamic = "force-dynamic";

const fmt = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};
const ratingColor = (r: number) => (r <= 3 ? "bg-red-400/80" : r <= 6 ? "bg-warn/80" : r <= 8 ? "bg-accent/80" : "bg-emerald-400/90");

/** One saved logbook entry: every run with its result, car, setup (and what changed), prep and feedback. */
export default async function LogbookEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const e = await getLogbookEntry(await currentUserId(), id);
  if (!e) notFound();

  // Group runs by transponder (one car / class each), keeping running order
  const groups = new Map<string, typeof e.runs>();
  for (const r of e.runs) groups.set(r.transponder ?? "", [...(groups.get(r.transponder ?? "") ?? []), r]);

  // What changed each time the setup changed within a group
  const pairs: [string, string][] = [];
  for (const runs of groups.values())
    runs.forEach((r, i) => {
      const prev = runs.slice(0, i).reverse().find((x) => x.setupId)?.setupId;
      if (r.setupId && prev && prev !== r.setupId) pairs.push([prev, r.setupId]);
    });
  const changes = await setupChanges(pairs);

  const sm = e.summary as { runs?: number; bestLap?: string | null; bestFinish?: { pos: number; of: number; label: string } | null; avgRating?: number | null; versions?: string[] };
  const bestLap = lapSeconds(sm.bestLap);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8">
      <PageHeader back="/events" eyebrow={`${e.kind === "race" ? "Race event" : "Practice day"} · ${fmt(e.date)}`} title={e.name} sub={e.trackName ?? e.trackSlug} />
      <LogbookHeader id={e.id} name={e.name} notes={e.notes ?? ""} savedAt={e.savedAt.toISOString()} />

      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Runs" value={String(sm.runs ?? e.runs.length)} />
        <Tile label="Best finish" value={sm.bestFinish ? `${ordinal(sm.bestFinish.pos)}/${sm.bestFinish.of}` : "–"} sub={sm.bestFinish?.label} />
        <Tile label="Fast lap" value={sm.bestLap ?? "–"} />
        <Tile label="Avg feel" value={sm.avgRating != null ? `${sm.avgRating}/10` : "–"} sub={sm.versions?.length ? `${sm.versions.length} setup${sm.versions.length === 1 ? "" : "s"}` : undefined} />
      </div>

      {[...groups.entries()].map(([tx, runs]) => (
        <section key={tx} className="mb-5 overflow-hidden rounded-xl border border-line bg-surface-1">
          <div className="border-b border-line px-4 py-3">
            <div className="text-sm font-medium text-ink-primary">{runs[0].carLabel ?? "No car linked"}</div>
            <div className="text-xs text-ink-muted">
              {[runs[0].className, tx && `transponder ${tx}`].filter(Boolean).join(" · ")}
            </div>
          </div>
          <ul>
            {runs.map((r, i) => {
              const res = r.result as LogResult;
              const prep = r.prep as Prep | null;
              const fb = r.feedback as Feedback | null;
              const prev = runs.slice(0, i).reverse().find((x) => x.setupId)?.setupId;
              const ch = r.setupId && prev && prev !== r.setupId ? changes[`${prev}>${r.setupId}`] : undefined;
              const isBest = Number.isFinite(bestLap) && lapSeconds(res.fastLap) === bestLap;
              return (
                <li key={r.id} className="grid gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[9rem_11rem_1fr_1fr]">
                  {/* Run + result */}
                  <div>
                    <div className="text-sm text-ink-primary">{r.label}</div>
                    {e.kind === "race" && res.state !== "done" ? (
                      <div className="text-xs text-ink-muted">{res.state === "skipped" ? "Not run" : "Not run yet when saved"}</div>
                    ) : (
                      <div className="font-mono text-xs text-ink-secondary">
                        {res.pos ? (
                          <span className={res.pos === 1 ? "text-warn" : "text-ink-primary"}>
                            {ordinal(res.pos)}
                            <span className="text-ink-muted">/{res.of}</span>{" "}
                          </span>
                        ) : null}
                        {res.lapsTime ?? (res.laps != null ? `${res.laps} laps` : "")}
                      </div>
                    )}
                  </div>
                  <div className="font-mono text-xs text-ink-secondary">
                    <div>
                      fast <span className={isBest ? "text-accent" : "text-ink-primary"}>{res.fastLap ?? "–"}</span>
                      {res.fastLapNo ? <span className="text-ink-muted"> L{res.fastLapNo}</span> : null}
                    </div>
                    {res.top5 && <div>top 5 {res.top5}</div>}
                    {res.avg && <div>avg {res.avg}</div>}
                    {res.consistency && <div>cons. {String(res.consistency).replace(/%?$/, "%")}</div>}
                  </div>

                  {/* Setup + prep */}
                  <div className="min-w-0 space-y-1 text-xs">
                    {r.setupId ? (
                      <Link
                        href={r.carModelId ? `/models/${r.carModelId}/setups/${r.setupId}` : "#"}
                        className="inline-flex max-w-full items-center gap-1.5 hover:text-accent"
                      >
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                            ch ? "bg-accent font-semibold text-surface-0" : r.setupPinned ? "border border-accent/60 text-accent" : "text-ink-muted"
                          }`}
                        >
                          {r.setupLabel?.split(" · ")[0]}
                          {!r.setupPinned && " ↓"}
                        </span>
                        <span className="truncate text-ink-secondary">{r.setupLabel?.split(" · ").slice(1).join(" · ")}</span>
                      </Link>
                    ) : (
                      <span className="text-ink-muted">No setup attached</span>
                    )}
                    {ch && ch.length > 0 && (
                      <div className="text-[11px] text-ink-muted">
                        Changed:{" "}
                        {ch.slice(0, 6).map((c, k) => (
                          <span key={k} className="mr-2 inline-block">
                            <span className="text-ink-secondary">{c.label}</span> {c.from} → <span className="text-ink-primary">{c.to}</span>
                          </span>
                        ))}
                        {ch.length > 6 && <span>+{ch.length - 6} more</span>}
                      </div>
                    )}
                    {prep && (
                      <div className="border-l-2 border-warn/50 pl-2 text-[11px] text-ink-secondary">
                        {prepSummary(prep).map((l, k) => (
                          <div key={k} className="truncate">
                            {l}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Feedback */}
                  <div className="min-w-0 text-xs">
                    {fb ? (
                      <div className="space-y-1">
                        {fb.rating != null && (
                          <span className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold text-surface-0 ${ratingColor(fb.rating)}`}>{fb.rating}/10</span>
                        )}
                        <div className="text-[11px] text-ink-secondary">
                          {[
                            ...BALANCE.map(([k, l]) => (fb[k] !== null ? `${l}: ${balanceWords(fb[k])}` : null)),
                            ...FEEL.map(([k, l, lo, hi]) =>
                              fb[k] !== null ? `${l}: ${fb[k] === 0 ? "about right" : (fb[k]! < 0 ? lo : hi).toLowerCase()}` : null,
                            ),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                        {fb.notes && <div className="whitespace-pre-line text-ink-primary">{fb.notes}</div>}
                      </div>
                    ) : (
                      <span className="text-ink-muted">No feedback</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-[11px] text-ink-muted">
        A frozen copy: it keeps the car each transponder was on when saved, so moving a transponder to another car later doesn&apos;t change it.
        Setups link to the saved versions.
      </p>
    </main>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string | null }) {
  return (
    <div className="rounded-lg border border-line bg-surface-1 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-ink-muted">{label}</div>
      <div className="font-mono text-lg text-ink-primary">{value}</div>
      {sub && <div className="truncate text-[11px] text-ink-muted">{sub}</div>}
    </div>
  );
}
