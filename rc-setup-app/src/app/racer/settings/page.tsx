import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { TimerSettings } from "@/components/racer/TimerSettings";
import { TimingSettings } from "@/components/racer/TimingSettings";
import { getRacerSettings, listBrands, listTransponders } from "@/lib/racer";
import { carChoices } from "@/lib/garage";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "timing", label: "Timing" },
  { key: "timer", label: "Timer" },
] as const;

/** Racer Dashboard settings: Timing (LiveRC track, event, transponders) and Timer. */
export default async function RacerSettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "timing" } = await searchParams;
  const [settings, txs, models, brands] = await Promise.all([getRacerSettings(), listTransponders(), carChoices(), listBrands()]);
  const brandName = new Map(brands.map((b) => [b.id, b.name]));

  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader title="Dashboard settings" eyebrow="Racer Dashboard" back="/racer" />
      <nav className="mb-4 flex gap-1 rounded-md border border-line bg-surface-1 p-1" aria-label="Settings">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/racer/settings?tab=${t.key}`}
            className={`flex-1 rounded px-3 py-1.5 text-center text-sm transition-colors ${
              tab === t.key ? "bg-surface-2 font-medium text-ink-primary" : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "timer" ? (
        <TimerSettings
          initial={{ turnaroundSec: settings.turnaroundSec, alertMin: settings.alertMin, tireSauceMin: settings.tireSauceMin }}
        />
      ) : (
        <TimingSettings
          settings={settings}
          txs={txs.map((t) => ({ id: t.id, number: t.number, classLabel: t.classLabel, carId: t.garageCarId, active: t.active, brand: t.brandId ? (brandName.get(t.brandId) ?? null) : null }))}
          models={models}
        />
      )}
    </main>
  );
}
