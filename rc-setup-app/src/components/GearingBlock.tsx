"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { saveValue } from "@/app/cars/[carId]/setups/[setupId]/actions";
import { finalDrive, type GearingConfig } from "@/lib/gearing";
import { valueKey, type SheetValues } from "@/lib/sheetValues";

type Key = "pinion" | "spur" | "internal";

/**
 * Gearing on the Summary: pinion, spur and internal ratio, with the final drive ratio worked out from them.
 * Editable on a master (each value saves as you go); read-only on a saved version.
 */
export function GearingBlock({
  config,
  values,
  editable,
  setupId,
  path = "",
  onCommit,
  compare = null,
}: {
  config: GearingConfig;
  values: SheetValues;
  editable: boolean;
  setupId?: string;
  path?: string;
  /** Instead of saving (e.g. a draft on the dashboard): told the new value. */
  onCommit?: (fieldId: string, value: string) => void;
  compare?: { label: string; values: SheetValues } | null;
}) {
  const read = (v: SheetValues, k: Key) => v[valueKey(config[k], null)] ?? "";
  const [local, setLocal] = useState<Record<Key, string>>({
    pinion: read(values, "pinion"),
    spur: read(values, "spur"),
    internal: read(values, "internal"),
  });
  const [, start] = useTransition();
  // Values saved but not yet back from the server keep what was typed (a refresh mid-save mustn't undo them)
  const pending = useRef(new Map<Key, string>());
  useEffect(() => {
    const server = {
      pinion: read(values, "pinion"),
      spur: read(values, "spur"),
      internal: read(values, "internal"),
    };
    setLocal((l) => {
      const next = { ...server };
      for (const [k, v] of pending.current) {
        if (server[k] === v) pending.current.delete(k);
        else next[k] = l[k];
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, config]);

  const fdr = finalDrive(
    local.spur,
    local.pinion,
    local.internal,
    config.internalDefault,
  );
  const before = compare
    ? finalDrive(
        read(compare.values, "spur"),
        read(compare.values, "pinion"),
        read(compare.values, "internal"),
        config.internalDefault,
      )
    : null;

  const commit = (k: Key, raw: string) => {
    const v = raw.trim().replace(",", ".").slice(0, 12);
    if (v === read(values, k) && v === local[k]) return;
    setLocal((l) => ({ ...l, [k]: v }));
    pending.current.set(k, v);
    if (onCommit) onCommit(config[k], v);
    else if (setupId) start(() => saveValue(setupId, config[k], null, v, path));
  };

  const cell = (
    k: Key,
    label: string,
    unit: string | null,
    placeholder = "",
  ) => {
    const was = compare ? read(compare.values, k) : null;
    const changed = was !== null && was !== local[k];
    return (
      <label className="flex flex-col items-center gap-0.5 text-center">
        <span className="text-[10px] font-medium leading-tight text-accent">
          {label}
        </span>
        {editable ? (
          <input
            className={`w-16 rounded border bg-surface-2 px-1.5 py-1 text-center font-mono text-[15px] text-ink-primary outline-none focus:border-accent ${
              changed ? "border-warn" : "border-line"
            }`}
            inputMode="decimal"
            value={local[k]}
            placeholder={placeholder}
            aria-label={label}
            onChange={(e) => setLocal((l) => ({ ...l, [k]: e.target.value }))}
            onBlur={(e) => commit(k, e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && (e.target as HTMLInputElement).blur()
            }
          />
        ) : (
          <span className="font-mono text-[15px] leading-tight text-ink-primary">
            {local[k] ||
              (k === "internal" && config.internalDefault ? (
                config.internalDefault
              ) : (
                <span className="text-ink-muted">—</span>
              ))}
            {local[k] && unit && (
              <span className="text-[10px] text-ink-muted">{unit}</span>
            )}
          </span>
        )}
        {changed && (
          <span className="text-[10px] text-warn">was {was || "—"}</span>
        )}
      </label>
    );
  };

  return (
    <section
      className="mx-auto mt-3 w-full max-w-lg rounded-md border border-line bg-surface-1 px-3 py-3"
      aria-label="Gearing"
    >
      <div className="mb-2 text-center font-mono text-[10px] font-semibold tracking-[0.2em] text-ink-muted">
        GEARING
      </div>
      <div className="flex flex-wrap items-start justify-center gap-x-5 gap-y-2">
        {cell("pinion", "Pinion", "T")}
        {cell("spur", "Spur", "T")}
        {cell(
          "internal",
          "Internal ratio",
          null,
          config.internalDefault ? String(config.internalDefault) : "",
        )}
        <div className="flex flex-col items-center gap-0.5 text-center">
          <span className="text-[10px] font-medium leading-tight text-accent">
            FDR
          </span>
          <span className="rounded bg-accent/10 px-2 py-1 font-mono text-[17px] font-semibold leading-tight text-ink-primary">
            {fdr !== null ? (
              fdr.toFixed(2)
            ) : (
              <span className="text-ink-muted">—</span>
            )}
          </span>
          {before !== null && fdr !== null && before !== fdr && (
            <span className="text-[10px] text-warn">
              was {before.toFixed(2)}
            </span>
          )}
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-ink-muted">
        FDR = (spur ÷ pinion) × internal ratio
        {fdr !== null && (
          <>
            {" "}
            · ({local.spur} ÷ {local.pinion}) ×{" "}
            {local.internal || config.internalDefault} = {fdr.toFixed(2)}
          </>
        )}
      </p>
    </section>
  );
}
