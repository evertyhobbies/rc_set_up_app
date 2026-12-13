"use client";

import { useState, useTransition } from "react";
import { addCatalogPartFromPicker } from "@/app/admin/catalog/partsActions";
import { catalogChoice, type CatalogChoice } from "@/lib/catalogPicks";
import { partKind } from "@/lib/partKinds";
import { btnGhost, btnPrimary, input } from "./PageHeader";

const ADD = "__add";

/**
 * Pick a part from the parts catalog: everyone's entries first, then the ones the racer added. "+ Add…" adds a
 * missing part to the catalog right here (the racer's own entry; an admin's is everyone's) and selects it.
 */
export function CatalogPartPicker({
  category,
  label,
  choices,
  value,
  onChange,
  onAdded,
}: {
  category: string; // lib/partKinds key: motors, escs, bodies…
  label: string;
  choices: CatalogChoice[];
  value: string | null; // the chosen entry's id
  onChange: (choice: CatalogChoice | null) => void;
  onAdded: (choice: CatalogChoice) => void; // put the new entry in the list
}) {
  const kind = partKind(category);
  const [adding, setAdding] = useState(false);
  const [brand, setBrand] = useState("");
  const [name, setName] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const everyone = choices.filter((c) => !c.mine);
  const mine = choices.filter((c) => c.mine);
  const one = kind?.one ?? "part";
  const brands = [
    ...new Set([...choices.map((c) => c.text.split(" ")[0]), ...(kind?.brands ?? [])]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  // Short fields only; long ones (notes, paint…) can be filled in later in the catalog
  const fields = (kind?.fields ?? []).filter((f) => !f.multiline).slice(0, 3);

  const reset = () => {
    setAdding(false);
    setBrand("");
    setName("");
    setDetails({});
    setError(null);
  };
  const save = () =>
    start(async () => {
      setError(null);
      const r = await addCatalogPartFromPicker({ category, brand, name, details, notes: "" });
      if (r.error || !r.id) return setError(r.error ?? `That ${one} didn't save`);
      const known = choices.find((c) => c.id === r.id);
      const choice = known ?? catalogChoice({ id: r.id, brand, name, details, mine: true });
      if (!known) onAdded(choice);
      onChange(choice);
      reset();
    });

  return (
    <div>
      <select
        className={`${input} mt-0.5`}
        value={adding ? ADD : (value ?? "")}
        aria-label={label}
        onChange={(e) => {
          if (e.target.value === ADD) return setAdding(true);
          setAdding(false);
          onChange(choices.find((c) => c.id === e.target.value) ?? null);
        }}
      >
        <option value="">None</option>
        {everyone.length > 0 && (
          <optgroup label="Parts catalog">
            {everyone.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </optgroup>
        )}
        {mine.length > 0 && (
          <optgroup label="Added by you">
            {mine.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </optgroup>
        )}
        <option value={ADD}>+ Add a {one} that isn&apos;t listed…</option>
      </select>

      {adding && (
        <div className="mt-2 space-y-2 rounded-md border border-line bg-surface-1 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <input
                className={input}
                list={`add-brands-${category}`}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Brand"
                aria-label={`New ${one} brand`}
                autoFocus
              />
              <datalist id={`add-brands-${category}`}>
                {brands.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
            <input
              className={input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={kind?.namePlaceholder ?? "Name"}
              aria-label={`New ${one} name`}
            />
            {fields.map((f) =>
              f.options ? (
                <select
                  key={f.key}
                  className={input}
                  value={details[f.key] ?? ""}
                  onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })}
                  aria-label={f.label}
                >
                  <option value="">{f.label} (optional)</option>
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  key={f.key}
                  className={input}
                  value={details[f.key] ?? ""}
                  onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })}
                  placeholder={`${f.placeholder} (optional)`}
                  aria-label={f.label}
                />
              ),
            )}
          </div>
          {error && <p className="text-sm text-red-300">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {/* A button, not a submit: this sits inside the car form */}
            <button type="button" className={btnPrimary} disabled={pending || !name.trim()} onClick={save}>
              {pending ? "Adding…" : `Add ${one}`}
            </button>
            <button type="button" className={btnGhost} onClick={reset}>
              Cancel
            </button>
            <span className="text-[11px] text-ink-muted">
              Saved to the parts catalog, so you can pick it again next time.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
