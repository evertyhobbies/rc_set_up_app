import Link from "next/link";
import { PracticeAnalysis } from "@/components/racer/PracticeAnalysis";
import { getRacerSettings, listTransponders, modelChoices } from "@/lib/racer";

export const dynamic = "force-dynamic";

/** Analysis of your practice runs per transponder, at the track your dashboard follows. */
export default async function AnalysisPage() {
  const [s, txs, models] = await Promise.all([getRacerSettings(), listTransponders(), modelChoices()]);
  const carLabel = new Map(models.map((m) => [m.id, m.label]));
  const list = txs.map((t) => ({ number: t.number, classLabel: t.classLabel, carLabel: t.carModelId ? (carLabel.get(t.carModelId) ?? null) : null }));

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8">
      <h1 className="text-3xl font-semibold tracking-tight text-ink-primary">Analysis</h1>
      <p className="mb-5 mt-1 text-sm text-ink-secondary">
        Your practice runs{s.trackName ? ` at ${s.trackName}` : ""}: pace, consistency, mistakes and how they&apos;re trending.
      </p>
      {!s.trackSlug || !list.length ? (
        <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-secondary">
          Add your transponders and pick your LiveRC track in <Link href="/settings" className="text-accent">Settings</Link> first.
        </div>
      ) : (
        <div className="flex flex-col overflow-hidden rounded-xl border border-line">
          <PracticeAnalysis txs={list} />
        </div>
      )}
    </main>
  );
}
