"use client";

import { useState, useTransition } from "react";
import { addBrand, addTransponder, deleteBrand, deleteTransponder, updateTransponder } from "@/app/racer/actions";
import { btnDanger, btnGhost, btnPrimary, input } from "../PageHeader";

type Brand = { id: string; name: string; system: string | null; notes: string | null; builtin: boolean };
type Tx = { id: string; number: string; brandId: string | null; classLabel: string | null; carModelId: string | null; active: boolean };
type Model = { id: string; label: string };

const ADD = "__add";
const card = "rounded-md border border-line bg-surface-1 p-4";

/** Admin: your transponders (manufacturer, number, alias, default car) and the manufacturer list. */
export function TransponderAdmin({ txs, brands, models }: { txs: Tx[]; brands: Brand[]; models: Model[] }) {
  const [list, setList] = useState(brands);
  const onBrandAdded = (b: Brand) => setList((l) => (l.some((x) => x.id === b.id) ? l : [...l, b]));

  return (
    <div className="space-y-4">
      <section className={card}>
        <h2 className="mb-1 text-sm font-medium text-ink-primary">Transponders</h2>
        <p className="mb-3 text-xs text-ink-muted">
          Your transponders, kept here once. Pick from this list when you set up timing at an event, and link each to the car it usually runs in.
        </p>
        <div className="space-y-2">
          {txs.map((t) => (
            <TxRow key={t.id} t={t} brands={list} models={models} onBrandAdded={onBrandAdded} />
          ))}
          {txs.length === 0 && <p className="text-sm text-ink-secondary">No transponders yet.</p>}
        </div>
        <AddTx brands={list} models={models} onBrandAdded={onBrandAdded} />
      </section>

      <BrandList brands={list} onBrandAdded={onBrandAdded} onDeleted={(id) => setList((l) => l.filter((b) => b.id !== id))} />
    </div>
  );
}

/** Manufacturer dropdown with "+ Add manufacturer…" at the bottom. */
function BrandSelect({
  value,
  onChange,
  brands,
  onBrandAdded,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  brands: Brand[];
  onBrandAdded: (b: Brand) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (adding)
    return (
      <div className="flex min-w-0 gap-1 sm:w-56">
        <input
          className={`${input} min-w-0`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Manufacturer name"
          aria-label="New manufacturer"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Escape") setAdding(false);
            if (e.key === "Enter") (e.currentTarget.nextSibling as HTMLButtonElement)?.click();
          }}
        />
        <button
          type="button"
          className={`${btnPrimary} px-2.5`}
          disabled={pending || !name.trim()}
          onClick={() =>
            start(async () => {
              const r = await addBrand(name, "");
              if (r.error) return setError(r.error);
              onBrandAdded({ id: r.id!, name: name.trim(), system: null, notes: null, builtin: false });
              onChange(r.id!);
              setAdding(false);
              setName("");
            })
          }
        >
          Add
        </button>
        {error && <span className="text-xs text-red-300">{error}</span>}
      </div>
    );

  return (
    <select
      className={`${input} w-auto sm:w-40`}
      value={value ?? ""}
      onChange={(e) => (e.target.value === ADD ? setAdding(true) : onChange(e.target.value || null))}
      aria-label="Manufacturer"
    >
      <option value="">Manufacturer…</option>
      {brands.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
      <option value={ADD}>+ Add manufacturer…</option>
    </select>
  );
}

function ModelSelect({ value, onChange, models }: { value: string | null; onChange: (v: string | null) => void; models: Model[] }) {
  return (
    <select className={`${input} w-auto sm:w-40`} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label="Car">
      <option value="">No car linked</option>
      {models.map((m) => (
        <option key={m.id} value={m.id}>
          {m.label}
        </option>
      ))}
    </select>
  );
}

function TxRow({ t, brands, models, onBrandAdded }: { t: Tx; brands: Brand[]; models: Model[]; onBrandAdded: (b: Brand) => void }) {
  const [alias, setAlias] = useState(t.classLabel ?? "");
  const [num, setNum] = useState(t.number);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: boolean }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
    });
  const brand = brands.find((b) => b.id === t.brandId);

  return (
    <div className="rounded-md border border-line bg-surface-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <BrandSelect value={t.brandId} brands={brands} onBrandAdded={onBrandAdded} onChange={(v) => run(() => updateTransponder(t.id, { brandId: v }))} />
        <div className="w-28 shrink-0">
          <input
            className={`${input} font-mono`}
            value={num}
            inputMode="numeric"
            onChange={(e) => setNum(e.target.value.replace(/\D/g, "").slice(0, 10))}
            onBlur={() => num !== t.number && run(() => updateTransponder(t.id, { number: num }))}
            aria-label="Transponder number"
          />
        </div>
        <input
          className={`${input} min-w-[8rem] flex-1`}
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          onBlur={() => alias.trim() !== (t.classLabel ?? "") && run(() => updateTransponder(t.id, { classLabel: alias }))}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          placeholder="Alias, e.g. 25.5 TC"
          aria-label={`Alias for ${t.number}`}
        />
        <ModelSelect value={t.carModelId} models={models} onChange={(v) => run(() => updateTransponder(t.id, { carModelId: v }, new Date().toLocaleDateString("en-CA")))} />
        {confirm ? (
          <span className="flex items-center gap-1">
            <button className={`${btnDanger} px-2.5 py-1.5`} disabled={pending} onClick={() => run(() => deleteTransponder(t.id))}>
              Delete
            </button>
            <button className={`${btnGhost} px-2.5 py-1.5`} onClick={() => setConfirm(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button className={`${btnDanger} px-2.5 py-1.5`} aria-label={`Delete ${t.number}`} onClick={() => setConfirm(true)}>
            ✕
          </button>
        )}
      </div>
      {brand?.system && <p className="mt-1.5 text-[11px] text-ink-muted">{brand.system}</p>}
      {error && <p className="mt-1 text-sm text-red-300">{error}</p>}
    </div>
  );
}

function AddTx({ brands, models, onBrandAdded }: { brands: Brand[]; models: Model[]; onBrandAdded: (b: Brand) => void }) {
  const [brand, setBrand] = useState<string | null>(brands.find((b) => b.name === "MYLAPS")?.id ?? null);
  const [num, setNum] = useState("");
  const [alias, setAlias] = useState("");
  const [car, setCar] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Add transponder</div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const r = await addTransponder(num, alias, car, brand);
            if (r.error) setError(r.error);
            else {
              setNum("");
              setAlias("");
              setCar(null);
            }
          });
        }}
      >
        <BrandSelect value={brand} onChange={setBrand} brands={brands} onBrandAdded={onBrandAdded} />
        <div className="w-28 shrink-0">
          <input
            className={`${input} font-mono`}
            value={num}
            onChange={(e) => setNum(e.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="1234567"
            inputMode="numeric"
            aria-label="New transponder number"
          />
        </div>
        <input className={`${input} min-w-[8rem] flex-1`} value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="Alias" aria-label="New alias" />
        <ModelSelect value={car} onChange={setCar} models={models} />
        <button type="submit" className={btnPrimary} disabled={pending || num.length < 5}>
          {pending ? "Adding…" : "Add"}
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </div>
  );
}

function BrandList({ brands, onBrandAdded, onDeleted }: { brands: Brand[]; onBrandAdded: (b: Brand) => void; onDeleted: (id: string) => void }) {
  const [name, setName] = useState("");
  const [system, setSystem] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className={card}>
      <h2 className="mb-1 text-sm font-medium text-ink-primary">Transponder manufacturers</h2>
      <p className="mb-3 text-xs text-ink-muted">The list in the Manufacturer dropdown. The common ones are built in; add any others you use.</p>
      <ul className="divide-y divide-line text-sm">
        {brands.map((b) => (
          <li key={b.id} className="flex items-start justify-between gap-3 py-2">
            <div className="min-w-0">
              <div className="text-ink-primary">
                {b.name}
                {!b.builtin && <span className="ml-2 rounded border border-line px-1 py-0.5 font-mono text-[10px] text-ink-muted">added</span>}
              </div>
              {(b.system || b.notes) && (
                <div className="text-xs text-ink-muted">
                  {b.system}
                  {b.system && b.notes ? " · " : ""}
                  {b.notes}
                </div>
              )}
            </div>
            {!b.builtin && (
              <button
                className="shrink-0 text-xs text-ink-muted hover:text-red-300"
                onClick={() =>
                  start(async () => {
                    const r = await deleteBrand(b.id);
                    if (r.ok) onDeleted(b.id);
                  })
                }
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError(null);
            const r = await addBrand(name, system);
            if (r.error) return setError(r.error);
            onBrandAdded({ id: r.id!, name: name.trim(), system: system.trim() || null, notes: null, builtin: false });
            setName("");
            setSystem("");
          });
        }}
      >
        <input className={`${input} sm:w-48`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Manufacturer" aria-label="Manufacturer name" />
        <input
          className={`${input} min-w-0 flex-1`}
          value={system}
          onChange={(e) => setSystem(e.target.value)}
          placeholder="Timing system it works with (optional)"
          aria-label="Timing system"
        />
        <button type="submit" className={btnGhost} disabled={pending || !name.trim()}>
          Add manufacturer
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </section>
  );
}
