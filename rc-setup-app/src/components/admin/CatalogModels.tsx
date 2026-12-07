"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { addModel, addModelYear, deleteModelYear, updateModel } from "@/app/admin/catalog/actions";
import type { CatalogModel } from "@/lib/catalog";
import { input } from "../PageHeader";

type Res = { ok?: boolean; error?: string };

/** Models & years: add a model (first year), add years, rename / change type or scale, delete empty years. */
export function CatalogModels({
  models,
  manufacturers,
  types,
  scales,
  isAdmin,
}: {
  models: CatalogModel[];
  manufacturers: string[];
  types: string[];
  scales: string[];
  isAdmin: boolean;
}) {
  const thisYear = new Date().getFullYear();
  const [mfr, setMfr] = useState(manufacturers[0] ?? "");
  const [model, setModel] = useState("");
  const [type, setType] = useState(types[0] ?? "");
  const [scale, setScale] = useState(scales.includes("1/10") ? "1/10" : (scales[0] ?? ""));
  const [year, setYear] = useState(String(thisYear));
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });

  const groups = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const list = models.filter((m) => !f || `${m.manufacturer} ${m.model} ${m.type} ${m.scale}`.toLowerCase().includes(f));
    const by = new Map<string, CatalogModel[]>();
    for (const m of list) by.set(m.manufacturer, [...(by.get(m.manufacturer) ?? []), m]);
    return [...by.entries()];
  }, [models, filter]);

  const sel = `${input.replace("w-full ", "")} w-auto`;

  return (
    <div className="space-y-4">
      <form
        className="rounded-xl border border-line bg-surface-1 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addModel({ manufacturer: mfr, model, type, scale, year: Number(year) }), () => setModel(""));
        }}
      >
        <div className="mb-2 text-sm font-medium text-ink-primary">Add a model</div>
        <div className="flex flex-wrap gap-2">
          <select className={sel} value={mfr} onChange={(e) => setMfr(e.target.value)} aria-label="Manufacturer">
            {manufacturers.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <div className="min-w-[9rem] flex-1">
            <input className={input} value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model, e.g. X4" aria-label="Model name" />
          </div>
          <select className={sel} value={type} onChange={(e) => setType(e.target.value)} aria-label="Car type">
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select className={sel} value={scale} onChange={(e) => setScale(e.target.value)} aria-label="Scale">
            {scales.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <div className="w-24">
            <input className={`${input} font-mono`} value={year} inputMode="numeric" onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} aria-label="Year" />
          </div>
          <button type="submit" disabled={pending || !model.trim() || year.length !== 4} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-surface-0 disabled:opacity-40">
            Add model
          </button>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          {isAdmin ? "Added to the catalog every racer picks from." : "Private to you."} Missing a manufacturer, type or scale? Add it in its tab first.
        </p>
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      </form>

      <input className={input} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter models" aria-label="Filter models" />

      {groups.map(([m, list]) => (
        <section key={m} className="overflow-hidden rounded-xl border border-line bg-surface-1">
          <h3 className="border-b border-line px-4 py-2 text-sm font-medium text-ink-primary">{m}</h3>
          <ul>
            {list.map((x) => (
              <ModelRow key={x.key} m={x} types={types} scales={scales} run={run} pending={pending} />
            ))}
          </ul>
        </section>
      ))}
      {groups.length === 0 && <p className="text-sm text-ink-muted">No models{filter ? " match" : " yet"}.</p>}
      <p className="text-xs text-ink-muted">
        Tap a year to open its setup sheet and files. <span className="text-accent">●</span> has a setup sheet. Years with setups, a sheet or
        files can&apos;t be deleted.
      </p>
    </div>
  );
}

function ModelRow({
  m,
  types,
  scales,
  run,
  pending,
}: {
  m: CatalogModel;
  types: string[];
  scales: string[];
  run: (fn: () => Promise<Res>, after?: () => void) => void;
  pending: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(m.model);
  const [type, setType] = useState(m.type);
  const [scale, setScale] = useState(m.scale ?? scales[0] ?? "");
  const [year, setYear] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const newest = m.years[0];
  const sel = `${input.replace("w-full ", "")} w-auto`;

  return (
    <li className="border-b border-line px-4 py-3 last:border-0">
      {editing ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => updateModel(newest.id, { model: name, type, scale }), () => setEditing(false));
          }}
        >
          <div className="min-w-[9rem] flex-1">
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} aria-label="Model name" autoFocus />
          </div>
          <select className={sel} value={type} onChange={(e) => setType(e.target.value)} aria-label="Car type">
            {[...new Set([m.type, ...types])].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select className={sel} value={scale} onChange={(e) => setScale(e.target.value)} aria-label="Scale">
            {[...new Set([m.scale ?? "", ...scales])].filter(Boolean).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button type="submit" disabled={pending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface-0">
            Save
          </button>
          <button type="button" className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-secondary" onClick={() => setEditing(false)}>
            Cancel
          </button>
          <p className="w-full text-xs text-ink-muted">Changes apply to all {m.years.length} year{m.years.length === 1 ? "" : "s"}.</p>
        </form>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="text-base text-ink-primary">{m.model}</span>
            <span className="ml-2 text-xs text-ink-muted">
              {m.type}
              {m.scale ? ` · ${m.scale}` : ""}
            </span>
            {!m.system && <span className="ml-2 rounded border border-line px-1 py-0.5 font-mono text-[10px] text-ink-muted">yours</span>}
          </div>
          {m.canEdit && (
            <button className="text-xs text-ink-secondary hover:text-accent" onClick={() => setEditing(true)}>
              Edit model
            </button>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {m.years.map((y) => {
          const used = y.setups > 0 || y.hasSheet || y.files > 0;
          return (
            <span key={y.id} className="flex items-center rounded-md border border-line bg-surface-2 text-sm">
              <Link
                href={m.canEdit ? `/admin/models/${y.id}` : `/models/${y.id}`}
                className="px-2.5 py-1 font-mono text-ink-primary hover:text-accent"
                title={[y.hasSheet ? "Setup sheet ✓" : "No setup sheet yet", y.setups ? `${y.setups} setups` : "", y.files ? `${y.files} files` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {y.year ?? "—"}
                {y.hasSheet && <span className="ml-1 text-accent">●</span>}
              </Link>
              {m.canEdit &&
                !used &&
                (confirm === y.id ? (
                  <button className="pr-2 text-xs text-red-300" disabled={pending} onClick={() => run(() => deleteModelYear(y.id), () => setConfirm(null))}>
                    delete?
                  </button>
                ) : (
                  <button className="pr-2 text-xs text-ink-muted hover:text-red-300" aria-label={`Delete ${y.year}`} onClick={() => setConfirm(y.id)}>
                    ✕
                  </button>
                ))}
            </span>
          );
        })}
        {m.canEdit && (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addModelYear(newest.id, Number(year)), () => setYear(""));
            }}
          >
            <div className="w-20">
              <input
                className={`${input} py-1 font-mono`}
                value={year}
                inputMode="numeric"
                onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="Year"
                aria-label={`Add a year to ${m.model}`}
              />
            </div>
            <button type="submit" disabled={pending || year.length !== 4} className="rounded-md border border-line px-2 py-1 text-sm text-ink-secondary hover:text-accent disabled:opacity-30">
              + Year
            </button>
          </form>
        )}
      </div>
    </li>
  );
}
