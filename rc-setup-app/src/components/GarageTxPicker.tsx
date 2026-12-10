"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTransponderCar } from "@/app/racer/actions";

export type GarageTx = { number: string; alias: string | null; carId: string | null; carName: string | null };

const today = () => new Date().toLocaleDateString("en-CA");

/**
 * A garage card's transponders: take one out (✕), or put any of yours in this car (it leaves the car it was in).
 * Changes count from today, so earlier runs stay with the car they were run in.
 */
export function GarageTxPicker({ carId, carName, all }: { carId: string; carName: string; all: GarageTx[] }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const here = all.filter((t) => t.carId === carId);
  const others = all.filter((t) => t.carId !== carId);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const move = (number: string, to: string | null) =>
    start(async () => {
      setError(null);
      const r = await setTransponderCar(number, to, today());
      if ("error" in r && r.error) return setError(r.error);
      setOpen(false);
      router.refresh();
    });

  return (
    <div ref={box} className="relative mt-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {here.map((t) => (
          <span key={t.number} className="inline-flex items-center rounded-md border border-line bg-surface-2 text-xs text-ink-secondary">
            <span className="px-2 py-0.5">
              <span className="font-mono text-ink-primary">{t.number}</span>
              {t.alias ? ` · ${t.alias}` : ""}
            </span>
            <button
              onClick={() => move(t.number, null)}
              disabled={pending}
              className="border-l border-line px-1.5 py-0.5 text-ink-muted hover:text-red-300"
              aria-label={`Take ${t.number} out of ${carName}`}
              title="Take it out of this car (from today)"
            >
              ✕
            </button>
          </span>
        ))}
        {!here.length && <span className="text-xs text-ink-muted">No transponder in it now</span>}
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          disabled={pending}
          className="rounded-md border border-dashed border-line px-2 py-0.5 text-xs text-ink-secondary hover:border-accent/50 hover:text-accent"
        >
          {pending ? "Saving…" : here.length ? "Switch" : "Put one in"}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
      {open && (
        <div className="absolute left-0 z-30 mt-1 w-72 rounded-lg border border-line bg-surface-1 p-2 shadow-lg">
          <p className="px-2 pb-1 text-[11px] text-ink-muted">Move a transponder into {carName} (from today)</p>
          {others.length ? (
            <ul className="max-h-60 overflow-y-auto">
              {others.map((t) => (
                <li key={t.number}>
                  <button
                    onClick={() => move(t.number, carId)}
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-surface-2"
                  >
                    <span className="min-w-0">
                      <span className="font-mono text-sm text-ink-primary">{t.number}</span>
                      {t.alias && <span className="text-xs text-ink-secondary"> · {t.alias}</span>}
                    </span>
                    <span className="shrink-0 truncate text-[11px] text-ink-muted">{t.carName ? `in ${t.carName}` : "not in a car"}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-1.5 text-xs text-ink-muted">All your transponders are in this car. Add more on the Racer Dashboard.</p>
          )}
        </div>
      )}
    </div>
  );
}
