"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addTransponder, updateTransponder } from "@/app/racer/actions";
import type { ModelChoice } from "./CarPicker";

type T = { id: string; number: string; classLabel: string | null; active: boolean };

/** Quick transponder picker beside Race event / Open practice: tick which you're running, or add one. */
export function TxQuick({ txs, models }: { txs: T[]; models: ModelChoice[] }) {
  const [open, setOpen] = useState(false);
  const [num, setNum] = useState("");
  const [cls, setCls] = useState("");
  const [car, setCar] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  // Ticks show at once; the saved state takes over when the page refreshes
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const txKey = txs.map((t) => `${t.id}:${t.active}`).join(",");
  useEffect(() => setTicked({}), [txKey]);
  const isOn = (t: T) => ticked[t.id] ?? t.active;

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

  const run = (fn: () => Promise<{ error?: string } | { ok: boolean }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if ("error" in r && r.error) return setError(r.error);
      after?.();
      router.refresh();
    });

  const on = txs.filter(isOn).length;
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex h-full items-center gap-1.5 rounded-md border border-line bg-surface-1 px-3 py-2 text-sm text-ink-primary hover:border-accent/40"
      >
        Transponders
        <span className="rounded bg-surface-2 px-1.5 text-xs text-ink-secondary">
          {on}/{txs.length}
        </span>
        <span className="text-ink-muted">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-1 w-80 rounded-lg border border-line bg-surface-1 p-3 shadow-lg">
          <p className="mb-2 text-xs text-ink-muted">Tick the transponders you&apos;re running today.</p>
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {txs.map((t) => (
              <li key={t.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-surface-2">
                  <input
                    type="checkbox"
                    checked={isOn(t)}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setTicked((m) => ({ ...m, [t.id]: v }));
                      run(() => updateTransponder(t.id, { active: v }));
                    }}
                    className="accent-[rgb(var(--accent))]"
                  />
                  <span className="flex-1 truncate text-sm text-ink-primary">{t.classLabel || "No class"}</span>
                  <span className="font-mono text-xs text-ink-muted">{t.number}</span>
                </label>
              </li>
            ))}
            {!txs.length && <li className="px-1.5 py-1 text-sm text-ink-muted">No transponders yet.</li>}
          </ul>
          <form
            className="mt-3 space-y-2 border-t border-line pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => addTransponder(num, cls, car || null),
                () => (setNum(""), setCls(""), setCar("")),
              );
            }}
          >
            <p className="text-xs font-medium text-ink-secondary">Add a transponder</p>
            <div className="flex gap-2">
              <input
                value={num}
                onChange={(e) => setNum(e.target.value)}
                inputMode="numeric"
                placeholder="Number"
                aria-label="Transponder number"
                className="w-28 rounded-md border border-line bg-surface-2 px-2 py-1 font-mono text-sm text-ink-primary outline-none focus:border-accent"
              />
              <input
                value={cls}
                onChange={(e) => setCls(e.target.value)}
                placeholder="Class, e.g. 17.5 Buggy"
                aria-label="Class"
                className="min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2 py-1 text-sm text-ink-primary outline-none focus:border-accent"
              />
            </div>
            <select
              value={car}
              onChange={(e) => setCar(e.target.value)}
              aria-label="Car"
              className="w-full rounded-md border border-line bg-surface-2 px-2 py-1 text-sm text-ink-primary outline-none focus:border-accent"
            >
              <option value="">No car</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            {error && <p className="text-xs text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={pending || !num.trim()}
              className="w-full rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent disabled:opacity-50"
            >
              {pending ? "Saving…" : "Add transponder"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
