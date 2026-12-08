"use client";

import { useState, useTransition } from "react";
import { setTransponderCar } from "@/app/racer/actions";

export type ModelChoice = { id: string; label: string };

/** Today on this device, YYYY-MM-DD. */
export const localToday = () => new Date().toLocaleDateString("en-CA");

const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/**
 * Which car this chip was in on the day (or event) you're looking at. Changing it dates the move: the chip is in
 * that car from this day on, until its next change. Earlier days keep their car.
 */
export function CarPicker({
  number,
  carModelId,
  date,
  models,
  onChanged,
}: {
  number: string;
  carModelId: string | null;
  date: string | null;
  models: ModelChoice[];
  onChanged: () => void | Promise<void>;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!date) return null;
  return (
    <label className="flex items-center gap-1 text-[11px] text-ink-muted" title={`The car this transponder was in from ${short(date)} on`}>
      Car {short(date)}
      <select
        className="max-w-[11rem] truncate rounded border border-line bg-field px-1.5 py-0.5 text-[11px] text-field-ink disabled:opacity-50"
        value={carModelId ?? ""}
        disabled={pending}
        aria-label={`Car for ${number} on ${date}`}
        onChange={(e) => {
          const v = e.target.value || null;
          start(async () => {
            setError(null);
            const r = await setTransponderCar(number, v, date);
            if (r.error) return setError(r.error);
            await onChanged();
          });
        }}
      >
        <option value="">No car</option>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      {error && <span className="text-red-300">{error}</span>}
    </label>
  );
}
