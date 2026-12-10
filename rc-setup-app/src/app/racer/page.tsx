import Link from "next/link";
import { PageHeader, btnPrimary } from "@/components/PageHeader";
import { PracticeDashboard } from "@/components/racer/PracticeDashboard";
import { RaceDashboard } from "@/components/racer/RaceDashboard";
import { getRacerSettings, listBrands, listTransponders } from "@/lib/racer";
import { EventDialog } from "@/components/racer/EventDialog";
import { CarFilter } from "@/components/racer/CarFilter";
import { InsightsPanel } from "@/components/racer/InsightsPanel";
import { DashboardDays } from "@/components/racer/DashboardDays";
import { DayBar } from "@/components/racer/DayBar";
import { TxQuick } from "@/components/racer/TxQuick";
import { carChoices } from "@/lib/garage";
import { currentUserId } from "@/lib/currentUser";
import { carsOnDate } from "@/lib/transponderCars";

export const dynamic = "force-dynamic";

/**
 * Racer Dashboard. Race mode follows the chosen LiveRC event; Practice mode
 * (coming later) will follow the track's open-practice timing with the same transponders.
 */
export default async function RacerPage({ searchParams }: { searchParams: Promise<{ mode?: string; car?: string }> }) {
  const { mode = "race", car: carParam } = await searchParams;
  const [s, txs, models, userId, brands] = await Promise.all([
    getRacerSettings(),
    listTransponders(),
    carChoices(),
    currentUserId(),
    listBrands(),
  ]);
  const brandName = new Map(brands.map((b) => [b.id, b.name]));
  // Race mode: the car each chip is in for the event's day (practice resolves its own day)
  const carOf = mode === "practice" ? null : await carsOnDate(userId, s.eventDate);
  const carLabel = new Map(models.map((m) => [m.id, m.label]));
  const active = txs.filter((t) => t.active);
  const ready = !!(s.trackSlug && s.eventId && active.length);
  const allTx = active.map((t) => {
    const car = carOf ? carOf[t.number] ?? null : t.garageCarId;
    return { number: t.number, classLabel: t.classLabel, carId: car, carLabel: car ? (carLabel.get(car) ?? null) : null };
  });
  // ALL / one car: ?car=<transponder number>
  const only = carParam && allTx.some((t) => t.number === carParam) ? carParam : null;
  const txList = only ? allTx.filter((t) => t.number === only) : allTx;
  const trackLine = s.trackName
    ? `${s.trackName}${mode !== "practice" && s.eventName ? ` · ${s.eventName}` : mode === "practice" ? " · Open practice" : ""}`
    : "No track picked yet";

  return (
    <main className="mx-auto min-h-screen max-w-7xl bg-surface-0 px-5 py-8">
      <DashboardDays key={`${s.trackSlug ?? ""}:${s.eventId ?? ""}`}>
      <div className="mb-5 grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div>
      <PageHeader
        title="Racer Dashboard"
        sub={
          <>
            {trackLine}
            <EventDialog
              label={s.trackName ? (mode === "practice" ? "Change track" : "Change event") : "Pick track"}
              settings={{ trackSlug: s.trackSlug, trackName: s.trackName, eventId: s.eventId, eventName: s.eventName, eventDate: s.eventDate }}
              txs={txs.map((t) => ({ id: t.id, number: t.number, classLabel: t.classLabel, carId: t.garageCarId, active: t.active, brand: t.brandId ? (brandName.get(t.brandId) ?? null) : null }))}
              models={models}
              timer={{ turnaroundSec: s.turnaroundSec, alertMin: s.alertMin, tireSauceMin: s.tireSauceMin }}
            />
          </>
        }
        back="/"
      />

      <div className="mb-3 flex flex-wrap items-stretch gap-2">
      <div className="inline-flex rounded-md border border-line bg-surface-1 p-1" role="tablist" aria-label="Data source">
        {[
          { key: "race", label: "Race event" },
          { key: "practice", label: "Open practice" },
        ].map((m) => (
          <Link
            key={m.key}
            href={`/racer?mode=${m.key}${only ? `&car=${encodeURIComponent(only)}` : ""}`}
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
      <TxQuick txs={txs.map((t) => ({ id: t.id, number: t.number, classLabel: t.classLabel, active: t.active }))} models={models} />
      </div>

      <CarFilter txs={allTx} mode={mode} only={only} />
      {s.trackSlug && <DayBar trackSlug={s.trackSlug} />}
        </div>
        {s.trackSlug && allTx.length > 0 && (
          <InsightsPanel
            key={`${s.trackSlug}:${s.eventId ?? ""}:${allTx.map((t) => t.number).join(",")}`}
            txs={allTx.map((t) => ({ number: t.number, classLabel: t.classLabel, carLabel: t.carLabel }))}
            only={only}
            eventName={s.eventName}
          />
        )}
      </div>

      {mode === "practice" ? (
        s.trackSlug && active.length ? (
          <PracticeDashboard trackSlug={s.trackSlug} txs={txList} models={models} />
        ) : (
          <div className="rounded-md border border-line bg-surface-1 p-6 text-center">
            <p className="mb-1 text-sm text-ink-primary">Set up timing to see your practice</p>
            <p className="mb-4 text-sm text-ink-secondary">
              {!s.trackSlug ? "Pick a LiveRC track" : "Add your transponder numbers"} in Timing settings.
            </p>
            <Link href="/racer/settings" className={btnPrimary}>Open timing settings</Link>
          </div>
        )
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
          txs={txList}
          models={models}
          eventDate={s.eventDate ?? null}
        />
      )}
      </DashboardDays>
    </main>
  );
}
