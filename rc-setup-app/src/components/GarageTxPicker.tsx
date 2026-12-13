"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { addTransponder, setTransponderCar } from "@/app/racer/actions";
import { BrandSelect, type Brand } from "./admin/TransponderAdmin";
import { btnGhost, btnPrimary, input } from "./PageHeader";

export type GarageTx = { number: string; alias: string | null; carId: string | null; carName: string | null };

const today = () => new Date().toLocaleDateString("en-CA");

/**
 * A garage card's transponders: take one out (✕), or put any of yours in this car (it leaves the car it was in).
 * Changes count from today, so earlier runs stay with the car they were run in.
 */
export function GarageTxPicker({
  carId,
  carName,
  carClass,
  all,
  brands = [],
}: {
  carId: string;
  carName: string;
  carClass?: string | null;
  all: GarageTx[];
  brands?: Brand[];
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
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
        <button
          onClick={() => {
            setOpen(false);
            setAdding(true);
          }}
          className="rounded-md px-2 py-0.5 text-xs text-ink-muted hover:text-accent"
        >
          + New transponder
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
            <p className="px-2 py-1.5 text-xs text-ink-muted">All your transponders are in this car.</p>
          )}
          <button
            onClick={() => {
              setOpen(false);
              setAdding(true);
            }}
            className="mt-1 w-full rounded border-t border-line px-2 pt-2 pb-1 text-left text-xs text-accent hover:underline"
          >
            + New transponder…
          </button>
        </div>
      )}
      {adding && (
        <NewTransponder
          carId={carId}
          carName={carName}
          carClass={carClass ?? ""}
          brands={brands}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

/** Pop-up: add a transponder to your list (manufacturer, number, alias) and, by default, put it in this car. */
function NewTransponder({
  carId,
  carName,
  carClass,
  brands,
  onClose,
}: {
  carId: string;
  carName: string;
  carClass: string;
  brands: Brand[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [list, setList] = useState(brands);
  const [brand, setBrand] = useState<string | null>(brands.find((b) => b.name === "MYLAPS")?.id ?? null);
  const [num, setNum] = useState("");
  const [alias, setAlias] = useState(carClass);
  const [inCar, setInCar] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const picked = list.find((b) => b.id === brand);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const save = () =>
    start(async () => {
      setError(null);
      const r = await addTransponder(num, alias, inCar ? carId : null, brand);
      if (r.error) return setError(r.error);
      onClose();
      router.refresh();
    });

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="new-tx-title" className="w-full max-w-md rounded-xl border border-line bg-surface-1 p-5 shadow-xl">
        <h2 id="new-tx-title" className="text-base font-medium text-ink-primary">
          New transponder
        </h2>
        <p className="mt-0.5 text-xs text-ink-muted">Added to your transponders, so LiveRC timing finds your runs.</p>
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="text-[11px] text-ink-muted">
            Manufacturer
            <div className="mt-0.5">
              <BrandSelect
                value={brand}
                onChange={setBrand}
                brands={list}
                onBrandAdded={(b) => setList((l) => [...l, b])}
              />
            </div>
            {picked?.system && <p className="mt-1">{picked.system}</p>}
          </div>
          <label className="block text-[11px] text-ink-muted">
            Number
            <input
              className={`${input} mt-0.5 font-mono`}
              value={num}
              onChange={(e) => setNum(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="1234567"
              inputMode="numeric"
              autoFocus
            />
          </label>
          <label className="block text-[11px] text-ink-muted">
            Alias (optional)
            <input
              className={`${input} mt-0.5`}
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="e.g. 21.5 TC"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-secondary">
            <input type="checkbox" checked={inCar} onChange={(e) => setInCar(e.target.checked)} />
            Put it in {carName} (from today)
          </label>
          {error && <p className="text-sm text-red-300">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary} disabled={pending || num.length < 5}>
              {pending ? "Adding…" : "Add transponder"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
