import Link from "next/link";
import { PageHeader, btnGhost, btnPrimary } from "@/components/PageHeader";
import { RaceDashboard } from "@/components/racer/RaceDashboard";
import { getRacerSettings, listTransponders, modelChoices } from "@/lib/racer";

export const dynamic = "force-dynamic";

/**
 * Racer Dashboard. Race mode follows the chosen LiveRC event; Practice mode
 * (coming later) will follow the track's open-practice timing with the same transponders.
 */
export default async function RacerPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode = "race" } = await searchParams;
  const [s, txs, models] = await Promise.all([getRacerSettings(), listTransponders(), modelChoices()]);
  const carLabel = new Map(models.map((m) => [m.id, m.label]));
  const active = txs.filter((t) => t.active);
  const ready = !!(s.trackSlug && s.eventId && active.length);

  return (
    <main className="mx-auto min-h-screen max-w-7xl bg-surface-0 px-5 py-8">
      <PageHeader
        title="Racer Dashboard"
        sub={s.trackName ? `${s.trackName}${s.eventName ? ` · ${s.eventName}` : ""}` : "No track picked yet"}
        back="/"
        right={<Link href="/racer/settings" className={btnGhost}>Settings</Link>}
      />

      <div className="mb-5 inline-flex rounded-md border border-line bg-surface-1 p-1" role="tablist" aria-label="Data source">
        {[
          { key: "race", label: "Race event" },
          { key: "practice", label: "Open practice" },
        ].map((m) => (
          <Link
            key={m.key}
            href={`/racer?mode=${m.key}`}
            role="tab"
            aria-selected={mode === m.key}
            className={`rounded px-4 py-1.5 text-sm transition-colors ${
              mode === m.key ? "bg-surface-2 font-medium text-ink-primary" : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {m.label}
          </Link>
        ))}
      </div>

      {mode === "practice" ? (
        <div className="rounded-md border border-dashed border-line p-8 text-center text-sm text-ink-secondary">
          Open practice timing is coming after race mode. It will use the same track and transponders.
        </div>
      ) : !ready ? (
        <div className="rounded-md border border-line bg-surface-1 p-6 text-center">
          <p className="mb-1 text-sm text-ink-primary">Set up timing to see your heats</p>
          <p className="mb-4 text-sm text-ink-secondary">
            {!s.trackSlug ? "Pick a LiveRC track" : !s.eventId ? "Pick the race event" : "Add your transponder numbers"} in Timing settings.
          </p>
          <Link href="/racer/settings" className={btnPrimary}>Open timing settings</Link>
        </div>
      ) : (
        <RaceDashboard
          trackSlug={s.trackSlug!}
          eventId={s.eventId!}
          timers={{ turnaroundSec: s.turnaroundSec, alertMin: s.alertMin, tireSauceMin: s.tireSauceMin }}
          txs={active.map((t) => ({
            number: t.number,
            classLabel: t.classLabel,
            carModelId: t.carModelId,
            carLabel: t.carModelId ? carLabel.get(t.carModelId) ?? null : null,
          }))}
        />
      )}
    </main>
  );
}
