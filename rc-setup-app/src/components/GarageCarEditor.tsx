"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createGarageCar,
  deleteGarageCar,
  updateGarageCar,
  type CarInput,
} from "@/app/garage/actions";
import { btnDanger, btnGhost, btnPrimary, input } from "./PageHeader";

export type ChassisChoice = {
  id: string;
  manufacturer: string;
  name: string;
  type: string;
  scale: string | null;
};
export type PartChoice = { id: string; label: string };
export type EditableCar = CarInput & { id: string; versions: number };

/** Add or edit a garage car: a name and class on a catalog chassis, plus body, motor, ESC and notes. */
export function GarageCarEditor({
  car,
  chassis,
  motors,
  escs,
  onClose,
}: {
  car: EditableCar | null; // null = new car
  chassis: ChassisChoice[];
  motors: PartChoice[];
  escs: PartChoice[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [f, setF] = useState<CarInput>(
    car ?? {
      name: "",
      carClass: "",
      body: "",
      notes: "",
      chassisModelId: "",
      motorPartId: null,
      escPartId: null,
    },
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();
  const locked = !!car && car.versions > 0;
  const set = (patch: Partial<CarInput>) => setF({ ...f, ...patch });

  const byMfr = new Map<string, ChassisChoice[]>();
  for (const c of chassis)
    byMfr.set(c.manufacturer, [...(byMfr.get(c.manufacturer) ?? []), c]);

  const save = () =>
    start(async () => {
      setError(null);
      const r = car
        ? await updateGarageCar(car.id, f)
        : await createGarageCar(f);
      if (r.error) return setError(r.error);
      router.refresh();
      onClose();
    });
  const remove = () =>
    start(async () => {
      setError(null);
      const r = await deleteGarageCar(car!.id);
      if (r.error) return setError(r.error);
      router.refresh();
      onClose();
    });

  const label = "block text-xs text-ink-secondary";
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Name
          <input
            className={`${input} mt-0.5`}
            value={f.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="e.g. 25.5 TC"
            aria-label="Car name"
            autoFocus={!car}
          />
        </label>
        <label className={label}>
          Class
          <input
            className={`${input} mt-0.5`}
            value={f.carClass}
            onChange={(e) => set({ carClass: e.target.value })}
            placeholder="e.g. 25.5 Touring, 21.5 USGT"
            aria-label="Class"
          />
        </label>
      </div>

      <label className={label}>
        Chassis
        <select
          className={`${input} mt-0.5 disabled:opacity-60`}
          value={f.chassisModelId}
          onChange={(e) => set({ chassisModelId: e.target.value })}
          disabled={locked}
          aria-label="Chassis"
        >
          <option value="">Pick the chassis it&apos;s built on…</option>
          {[...byMfr.entries()].map(([m, list]) => (
            <optgroup key={m} label={m}>
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {m} {c.name} · {c.type}
                  {c.scale ? ` ${c.scale}` : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {locked && (
          <span className="mt-0.5 block text-[11px] text-ink-muted">
            Fixed: this car has setup versions on this chassis&apos;s sheet.
          </span>
        )}
      </label>

      <label className={label}>
        Body
        <input
          className={`${input} mt-0.5`}
          value={f.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder="e.g. Porsche 911 GT3 R"
          aria-label="Body"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Motor
          <select
            className={`${input} mt-0.5`}
            value={f.motorPartId ?? ""}
            onChange={(e) => set({ motorPartId: e.target.value || null })}
            aria-label="Motor"
          >
            <option value="">
              {motors.length ? "None" : "None in My Parts yet"}
            </option>
            {motors.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          ESC
          <select
            className={`${input} mt-0.5`}
            value={f.escPartId ?? ""}
            onChange={(e) => set({ escPartId: e.target.value || null })}
            aria-label="ESC"
          >
            <option value="">
              {escs.length ? "None" : "None in My Parts yet"}
            </option>
            {escs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className={label}>
        Notes
        <textarea
          className={`${input} mt-0.5 min-h-[64px] resize-y`}
          value={f.notes}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="Chassis number, build date, anything to remember"
          aria-label="Notes"
        />
      </label>

      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          className={btnPrimary}
          disabled={pending || !f.name.trim() || !f.chassisModelId}
        >
          {pending ? "Saving…" : car ? "Save" : "Add car"}
        </button>
        <button type="button" className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        {car && (
          <span className="ml-auto">
            {confirmDelete ? (
              <button
                type="button"
                className={btnDanger}
                disabled={pending}
                onClick={remove}
              >
                Delete {car.name}?
              </button>
            ) : (
              <button
                type="button"
                className="text-xs text-ink-muted hover:text-red-300"
                onClick={() => setConfirmDelete(true)}
              >
                Delete car
              </button>
            )}
          </span>
        )}
      </div>
    </form>
  );
}
