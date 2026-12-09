"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  addPart,
  deletePart,
  setPartQty,
  setPartRetired,
  updatePart,
  type PartInput,
} from "@/app/admin/parts/actions";
import { partKind, type PartKind } from "@/lib/partKinds";
import type { CatalogPart } from "@/lib/partCatalog";
import { FluidReference } from "./FluidReference";
import { input } from "../PageHeader";

export type Part = {
  id: string;
  brand: string | null;
  name: string;
  details: Record<string, string>;
  qty: number;
  carId: string | null;
  retired: boolean;
  notes: string | null;
};
type Model = { id: string; label: string };
type Res = { ok?: boolean; error?: string };

const field = input;
const fieldAuto = `${input.replace("w-full ", "")} w-full`;
const widths = { sm: "sm:w-32", md: "sm:w-48" } as const;

const empty = (): PartInput => ({
  brand: "",
  name: "",
  details: {},
  qty: 1,
  carId: null,
  notes: "",
});

/** One My Parts tab: add, edit, quantity, retire and delete your parts of one kind. */
export function PartsManager({
  kind: sent,
  items,
  models,
  brands,
  catalog = [],
}: {
  kind: PartKind;
  items: Part[];
  models: Model[];
  brands: string[];
  catalog?: CatalogPart[];
}) {
  // The server sends plain data; functions (like fill) come from the shared kind list here
  const kind = partKind(sent.key) ?? sent;
  const [showRetired, setShowRetired] = useState(false);
  const [filter, setFilter] = useState("");
  const active = items.filter((p) => !p.retired);
  const retired = items.filter((p) => p.retired);
  const carLabel = useMemo(
    () => new Map(models.map((m) => [m.id, m.label])),
    [models],
  );

  const shown = (list: Part[]) => {
    const f = filter.trim().toLowerCase();
    return list.filter(
      (p) =>
        !f ||
        [
          p.brand,
          p.name,
          ...Object.values(p.details),
          p.notes,
          carLabel.get(p.carId ?? ""),
        ]
          .join(" ")
          .toLowerCase()
          .includes(f),
    );
  };
  const byBrand = (list: Part[]) => {
    const m = new Map<string, Part[]>();
    for (const p of shown(list))
      m.set(p.brand || "No brand", [
        ...(m.get(p.brand || "No brand") ?? []),
        p,
      ]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  };

  return (
    <div className="space-y-4">
      {kind.reference && <FluidReference which={kind.reference} />}
      <div className="rounded-xl border border-line bg-surface-1 p-4">
        <div className="mb-2 text-sm font-medium text-ink-primary">
          Add a {kind.one}
        </div>
        <PartForm
          kind={kind}
          models={models}
          brands={brands}
          initial={empty()}
          submitLabel={`Add ${kind.one}`}
          onSubmit={(v) => addPart(kind.key, v)}
          resetOnSave
          fill={catalog}
        />
      </div>

      {items.length > 3 && (
        <input
          className={field}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={`Filter your ${kind.label.toLowerCase()}`}
          aria-label="Filter"
        />
      )}

      {active.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-secondary">
          No {kind.label.toLowerCase()} yet.
        </p>
      ) : (
        byBrand(active).map(([brand, list]) => (
          <section
            key={brand}
            className="overflow-hidden rounded-xl border border-line bg-surface-1"
          >
            <h3 className="border-b border-line px-4 py-2 text-sm font-medium text-ink-primary">
              {brand}{" "}
              <span className="text-xs font-normal text-ink-muted">
                · {list.reduce((n, p) => n + p.qty, 0)}
              </span>
            </h3>
            <ul>
              {list.map((p) => (
                <PartRow
                  key={p.id}
                  p={p}
                  kind={kind}
                  models={models}
                  brands={brands}
                  car={carLabel.get(p.carId ?? "") ?? null}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {retired.length > 0 && (
        <div>
          <button
            className="text-sm text-ink-secondary hover:text-accent"
            onClick={() => setShowRetired((s) => !s)}
          >
            {showRetired ? "Hide" : "Show"} retired ({retired.length})
          </button>
          {showRetired && (
            <ul className="mt-2 overflow-hidden rounded-xl border border-line bg-surface-1 opacity-70">
              {shown(retired).map((p) => (
                <PartRow
                  key={p.id}
                  p={p}
                  kind={kind}
                  models={models}
                  brands={brands}
                  car={carLabel.get(p.carId ?? "") ?? null}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function PartForm({
  kind,
  models,
  brands,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  resetOnSave,
  fill = [],
}: {
  kind: PartKind;
  models: Model[];
  brands: string[];
  initial: PartInput;
  submitLabel: string;
  onSubmit: (v: PartInput) => Promise<Res>;
  onCancel?: () => void;
  resetOnSave?: boolean;
  /** Catalog entries to fill the form from */
  fill?: CatalogPart[];
}) {
  const [v, setV] = useState<PartInput>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const listId = `brands-${kind.key}`;
  const catalog = resetOnSave ? fill : [];
  const catalogBrands = [...new Set(catalog.map((c) => c.brand))];
  const set = (patch: Partial<PartInput>) => setV((x) => ({ ...x, ...patch }));
  // Fields filled in for you (shock oil cSt from the weight, …); anything you type yourself is left alone
  const auto = useRef(new Set<string>());
  const setDetail = (k: string, val: string) =>
    setV((x) => {
      auto.current.delete(k);
      const details = { ...x.details, [k]: val };
      for (const [fk, fv] of Object.entries(kind.fill?.(k, val) ?? {})) {
        if (!details[fk] || auto.current.has(fk)) {
          details[fk] = fv;
          if (fv) auto.current.add(fk);
          else auto.current.delete(fk);
        }
      }
      return { ...x, details };
    });

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await onSubmit(v);
          if (r.error) setError(r.error);
          else if (resetOnSave) {
            auto.current.clear();
            setV({ ...empty(), brand: v.brand });
          }
        });
      }}
    >
      {catalog.length > 0 && (
        <select
          aria-label="Fill from catalog"
          className={`${fieldAuto} sm:max-w-md`}
          value=""
          onChange={(e) => {
            const c = catalog[Number(e.target.value)];
            if (!c) return;
            auto.current.clear();
            setV((x) => ({
              ...x,
              brand: c.brand,
              name: c.name,
              details: { ...c.details },
              notes: c.notes ?? x.notes,
            }));
          }}
        >
          <option value="">Fill from catalog…</option>
          {catalogBrands.map((b) => (
            <optgroup key={b} label={b}>
              {catalog.map((c, i) =>
                c.brand === b ? (
                  <option key={i} value={i}>
                    {c.name}
                    {c.details.partNo ? ` · ${c.details.partNo}` : ""}
                  </option>
                ) : null,
              )}
            </optgroup>
          ))}
        </select>
      )}
      <div className="flex flex-wrap gap-2">
        <div className="w-full sm:w-44">
          <input
            className={field}
            list={listId}
            value={v.brand}
            onChange={(e) => set({ brand: e.target.value })}
            placeholder="Brand"
            aria-label="Brand"
          />
          <datalist id={listId}>
            {brands.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </div>
        <div className="min-w-[12rem] flex-1">
          <input
            className={field}
            value={v.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder={kind.namePlaceholder}
            aria-label="Name"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {kind.fields
          .filter((f) => !f.multiline)
          .map((f) => (
            <div key={f.key} className={`w-full ${widths[f.width ?? "md"]}`}>
              {f.options ? (
                <select
                  className={fieldAuto}
                  value={v.details[f.key] ?? ""}
                  onChange={(e) => setDetail(f.key, e.target.value)}
                  aria-label={f.label}
                >
                  <option value="">{f.placeholder}…</option>
                  {f.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  className={field}
                  value={v.details[f.key] ?? ""}
                  onChange={(e) => setDetail(f.key, e.target.value)}
                  placeholder={f.placeholder}
                  aria-label={f.label}
                />
              )}
            </div>
          ))}
        <div className="w-full sm:w-52">
          <select
            className={fieldAuto}
            value={v.carId ?? ""}
            onChange={(e) => set({ carId: e.target.value || null })}
            aria-label="Car"
          >
            <option value="">Not in a car</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="w-20">
          <input
            className={`${field} font-mono`}
            value={v.qty}
            inputMode="numeric"
            onChange={(e) =>
              set({
                qty: Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || 0,
              })
            }
            aria-label="Quantity"
            title="Quantity"
          />
        </div>
      </div>
      {kind.fields
        .filter((f) => f.multiline)
        .map((f) => (
          <label key={f.key} className="block text-xs text-ink-secondary">
            {f.label}
            <textarea
              className={`${field} mt-0.5 min-h-[84px] resize-y leading-snug`}
              value={v.details[f.key] ?? ""}
              onChange={(e) => setDetail(f.key, e.target.value.slice(0, 1500))}
              placeholder={f.placeholder}
              aria-label={f.label}
              rows={3}
            />
          </label>
        ))}
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[12rem] flex-1">
          <input
            className={field}
            value={v.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Notes (optional)"
            aria-label="Notes"
          />
        </div>
        <button
          type="submit"
          disabled={pending || !v.name.trim()}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-40"
        >
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            className="rounded-md border border-line px-3 py-2 text-sm text-ink-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-300">{error}</p>}
    </form>
  );
}

function PartRow({
  p,
  kind,
  models,
  brands,
  car,
}: {
  p: Part;
  kind: PartKind;
  models: Model[];
  brands: string[];
  car: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [qty, setQty] = useState(p.qty);
  const [pending, start] = useTransition();
  const long = kind.fields.filter((f) => f.multiline && p.details[f.key]);
  const [more, setMore] = useState(false);
  const chips = kind.fields
    .filter((f) => !f.multiline)
    .map(
      (f) =>
        p.details[f.key] &&
        (f.suffix && /^[\d.]+$/.test(p.details[f.key])
          ? p.details[f.key] + f.suffix
          : p.details[f.key]),
    )
    .filter(Boolean);
  const stepper =
    "flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-secondary hover:text-ink-primary disabled:opacity-30";

  if (editing)
    return (
      <li className="border-b border-line px-4 py-3 last:border-0">
        <PartForm
          kind={kind}
          models={models}
          brands={brands}
          initial={{
            brand: p.brand ?? "",
            name: p.name,
            details: p.details,
            qty: p.qty,
            carId: p.carId,
            notes: p.notes ?? "",
          }}
          submitLabel="Save"
          onSubmit={async (v) => {
            const r = await updatePart(p.id, kind.key, v);
            if (r.ok) setEditing(false);
            return r;
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );

  const changeQty = (n: number) => {
    const q = Math.max(0, n);
    setQty(q);
    start(async () => void (await setPartQty(p.id, q)));
  };

  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-0">
      <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
        <div className="truncate text-sm text-ink-primary">
          {p.name}
          {p.retired && (
            <span className="ml-2 rounded border border-line px-1 py-0.5 font-mono text-[10px] text-ink-muted">
              retired
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
          {chips.map((c) => (
            <span
              key={c}
              className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-ink-secondary"
            >
              {c}
            </span>
          ))}
          {car && (
            <span className="rounded border border-accent/40 px-1.5 py-0.5 text-accent">
              {car}
            </span>
          )}
          {p.notes && (
            <span className="truncate text-ink-muted">{p.notes}</span>
          )}
        </div>
        {long.map((f) => (
          <div
            key={f.key}
            className="mt-1.5 rounded border-l-2 border-accent/40 pl-2 text-xs text-ink-secondary"
          >
            <span className="text-[10px] uppercase tracking-wide text-ink-muted">
              {f.label}
            </span>
            <p className={`whitespace-pre-line ${more ? "" : "line-clamp-2"}`}>
              {p.details[f.key]}
            </p>
            {(p.details[f.key].length > 140 ||
              p.details[f.key].includes("\n")) && (
              <button
                type="button"
                className="text-[11px] text-accent"
                onClick={() => setMore((m) => !m)}
              >
                {more ? "Less" : "More"}
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-1.5" title="Quantity">
        <button
          className={stepper}
          disabled={pending || qty <= 0}
          onClick={() => changeQty(qty - 1)}
          aria-label={`One fewer ${p.name}`}
        >
          −
        </button>
        <span className="w-7 text-center font-mono text-sm text-ink-primary">
          {qty}
        </span>
        <button
          className={stepper}
          disabled={pending}
          onClick={() => changeQty(qty + 1)}
          aria-label={`One more ${p.name}`}
        >
          +
        </button>
      </div>
      {confirm ? (
        <span className="flex items-center gap-1 text-xs">
          <button
            className="rounded px-2 py-1 text-red-300 hover:bg-red-950/40"
            disabled={pending}
            onClick={() => start(async () => void (await deletePart(p.id)))}
          >
            Delete
          </button>
          <button
            className="rounded px-2 py-1 text-ink-muted"
            onClick={() => setConfirm(false)}
          >
            Keep
          </button>
        </span>
      ) : (
        <span className="flex items-center gap-1 text-xs">
          <button
            className="rounded px-2 py-1 text-ink-secondary hover:text-accent"
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
          <button
            className="rounded px-2 py-1 text-ink-secondary hover:text-accent"
            disabled={pending}
            onClick={() =>
              start(async () => void (await setPartRetired(p.id, !p.retired)))
            }
          >
            {p.retired ? "Bring back" : "Retire"}
          </button>
          <button
            className="rounded px-2 py-1 text-ink-muted hover:text-red-300"
            onClick={() => setConfirm(true)}
          >
            Delete
          </button>
        </span>
      )}
    </li>
  );
}
