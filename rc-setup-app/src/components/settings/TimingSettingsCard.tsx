"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addTransponder, deleteTransponder, updateTransponder } from "@/app/racer/actions";
import { input } from "../PageHeader";

type Tx = { id: string; number: string; classLabel: string | null; carModelId: string | null; brand: string | null };
type Model = { id: string; label: string };

const label = "mb-2 text-sm font-medium text-ink-primary";
const help = "mt-1.5 text-xs text-ink-muted";

/**
 * Settings > Timing & results: transponder chips (add / remove), which car each
 * one is in (with its alias), and the LiveRC track/event the dashboard follows.
 */
export function TimingSettingsCard({
  txs,
  models,
  defaultBrandId,
  track,
}: {
  txs: Tx[];
  models: Model[];
  defaultBrandId: string | null;
  track: { name: string | null; event: string | null };
}) {
  const [num, setNum] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: boolean }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });

  return (
    <div className="space-y-6">
      <p className="text-sm text-ink-secondary">So your heats, results and practice laps come in by themselves from LiveRC.</p>

      <div>
        <div className={label}>Transponder numbers</div>
        <div className="mb-2 flex flex-wrap gap-2">
          {txs.map((t) => (
            <span key={t.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 py-1.5 pl-3 pr-1.5 font-mono text-sm text-ink-primary">
              {t.number}
              {confirm === t.id ? (
                <span className="flex items-center gap-1 font-sans text-xs">
                  <button className="rounded px-1.5 py-0.5 text-red-300 hover:bg-red-950/40" disabled={pending} onClick={() => run(() => deleteTransponder(t.id), () => setConfirm(null))}>
                    Remove
                  </button>
                  <button className="rounded px-1.5 py-0.5 text-ink-muted hover:text-ink-primary" onClick={() => setConfirm(null)}>
                    Keep
                  </button>
                </span>
              ) : (
                <button className="rounded px-1 text-ink-muted hover:text-ink-primary" aria-label={`Remove ${t.number}`} onClick={() => setConfirm(t.id)}>
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addTransponder(num, "", null, defaultBrandId), () => setNum(""));
          }}
        >
          <input
            className={`${input} py-3 pr-14 font-mono`}
            value={num}
            inputMode="numeric"
            onChange={(e) => setNum(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="Add another…"
            aria-label="Add a transponder number"
          />
          <button
            type="submit"
            disabled={pending || num.length < 5}
            aria-label="Add transponder"
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md border border-accent/50 text-lg text-accent disabled:opacity-30"
          >
            +
          </button>
        </form>
        <p className={help}>
          The lap-counting chip in your car. Add every one you race with, spares too.{" "}
          <Link href="/admin/transponders" className="text-accent">
            Manufacturers & details ›
          </Link>
        </p>
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      </div>

      {txs.length > 0 && (
        <div>
          <div className={label}>Which car each chip is in</div>
          <div className="space-y-2">
            {txs.map((t) => (
              <ChipRow key={t.id} t={t} models={models} />
            ))}
          </div>
          <p className={help}>The alias is how the chip shows on your dashboard, e.g. &ldquo;25.5 TC&rdquo;.</p>
        </div>
      )}

      <div className="border-t border-line pt-5">
        <div className={label}>Track & race event</div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 text-sm">
            {track.name ? (
              <>
                <div className="truncate text-ink-primary">{track.name}</div>
                <div className="truncate text-xs text-ink-muted">{track.event ?? "No event picked"}</div>
              </>
            ) : (
              <span className="text-ink-muted">No LiveRC track picked yet</span>
            )}
          </div>
          <Link href="/racer/settings" className="shrink-0 rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40">
            Change
          </Link>
        </div>
      </div>
    </div>
  );
}

function ChipRow({ t, models }: { t: Tx; models: Model[] }) {
  const [alias, setAlias] = useState(t.classLabel ?? "");
  const [car, setCar] = useState(t.carModelId);
  const [, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-20 shrink-0 font-mono text-sm text-ink-secondary">{t.number}</span>
      <div className="w-36 shrink-0">
        <input
          className={input}
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          onBlur={() => alias.trim() !== (t.classLabel ?? "") && start(async () => void (await updateTransponder(t.id, { classLabel: alias })))}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          placeholder="Alias"
          aria-label={`Alias for ${t.number}`}
        />
      </div>
      <select
        className={`${input} min-w-[12rem] flex-1`}
        value={car ?? ""}
        onChange={(e) => {
          const v = e.target.value || null;
          setCar(v);
          start(async () => void (await updateTransponder(t.id, { carModelId: v })));
        }}
        aria-label={`Car for ${t.number}`}
      >
        <option value="">No car linked</option>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      <Link
        href="/models/new"
        title="Add a car"
        aria-label="Add a car"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line text-lg text-ink-secondary hover:border-accent/40 hover:text-ink-primary"
      >
        +
      </Link>
    </div>
  );
}
