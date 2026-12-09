"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { saveValue } from "@/app/cars/[carId]/setups/[setupId]/actions";
import {
  BLOCK_KEYS,
  BLOCKS,
  type BlockField,
  type BlockKey,
  type SummaryExtras,
} from "@/lib/summaryBlocks";
import { valueKey, type SheetValues } from "@/lib/sheetValues";
import { photoFor } from "@/lib/catalogPicks";
import { GearingBlock } from "./GearingBlock";

type Common = {
  values: SheetValues;
  editable: boolean;
  setupId?: string;
  path?: string;
  /** Instead of saving (e.g. a draft on the dashboard): told the new value. */
  onCommit?: (fieldId: string, value: string) => void;
  compare?: { label: string; values: SheetValues } | null;
};

/** Gearing, Electronics, Tires and Body under the Summary drawing, as the model's Summary layout has them. */
export function SummaryExtrasView({
  extras,
  ...common
}: Common & { extras: SummaryExtras }) {
  return (
    <div className="flex w-full flex-col gap-3">
      {extras.gearing && <GearingBlock config={extras.gearing} {...common} />}
      {BLOCK_KEYS.map((k) =>
        extras.blocks[k] ? (
          <SummaryBlock
            key={k}
            block={k}
            ids={extras.blocks[k]!}
            carDefaults={extras.carDefaults}
            picks={extras.picks}
            off={extras.off[k] ?? []}
            {...common}
          />
        ) : null,
      )}
    </div>
  );
}

/** The main Summary with Gearing/Electronics/Tires/Body beside it on wide screens (stacked below when `stack`). */
export function WithExtras({
  main,
  side,
  stack = false,
}: {
  main: React.ReactNode;
  side: React.ReactNode | null;
  stack?: boolean;
}) {
  if (!side) return <>{main}</>;
  return stack ? (
    <div className="space-y-3">
      {main}
      {side}
    </div>
  ) : (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,32rem)_minmax(300px,380px)] lg:justify-center">
      <div className="min-w-0">{main}</div>
      {side}
    </div>
  );
}

function SummaryBlock({
  block,
  ids,
  carDefaults,
  picks,
  off,
  values,
  editable,
  setupId,
  path = "",
  onCommit,
  compare = null,
}: Common & {
  block: BlockKey;
  ids: Record<string, string>;
  carDefaults: SummaryExtras["carDefaults"];
  picks?: SummaryExtras["picks"];
  off: string[];
}) {
  const def = BLOCKS[block];
  const read = (v: SheetValues, f: BlockField) =>
    v[valueKey(ids[f.key], null)] ?? "";
  const snapshot = () =>
    Object.fromEntries(def.fields.map((f) => [f.key, read(values, f)]));
  const [local, setLocal] = useState<Record<string, string>>(snapshot);
  const [, start] = useTransition();
  // Values saved but not yet back from the server keep what was typed (a refresh mid-save mustn't undo them)
  const pending = useRef(new Map<string, string>());
  useEffect(() => {
    const server = snapshot();
    setLocal((l) => {
      const next = { ...server };
      for (const [k, v] of pending.current) {
        if (server[k] === v) pending.current.delete(k);
        else next[k] = l[k];
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, ids]);

  const commit = (f: BlockField, raw: string) => {
    let v = raw.trim().slice(0, f.kind === "number" ? 12 : 80);
    if (f.kind === "number") v = v.replace(",", ".");
    if (v === read(values, f) && v === local[f.key]) return;
    setLocal((l) => ({ ...l, [f.key]: v }));
    pending.current.set(f.key, v);
    if (onCommit) onCommit(ids[f.key], v);
    else if (setupId)
      start(() => saveValue(setupId, ids[f.key], null, v, path));
  };

  const cell = (f: BlockField) => {
    const fallback = f.carDefault ? (carDefaults[f.carDefault] ?? "") : "";
    const was = compare ? read(compare.values, f) : null;
    const changed = was !== null && was !== local[f.key];
    const wide = f.kind !== "number";
    const listId = f.part ? `catpick-${f.part}` : undefined;
    // A catalog part with a reference photo (a body…) shows it under the box
    const photo = f.part
      ? photoFor(picks?.[f.part], local[f.key] || fallback)
      : undefined;
    return (
      <label
        key={f.key}
        className={`flex flex-col gap-0.5 ${wide ? "min-w-[9rem] flex-1 basis-40" : "w-20 items-center text-center"}`}
      >
        <span className="text-[10px] font-medium leading-tight text-accent">
          {f.label}
          {f.unit && <span className="text-ink-muted"> ({f.unit})</span>}
        </span>
        {editable ? (
          <>
            <input
              className={`rounded border bg-surface-2 px-1.5 py-1 text-sm text-ink-primary outline-none placeholder:text-ink-muted focus:border-accent ${
                wide ? "" : "w-full text-center font-mono"
              } ${changed ? "border-warn" : "border-line"}`}
              inputMode={f.kind === "number" ? "decimal" : undefined}
              list={listId}
              value={local[f.key]}
              placeholder={fallback || (f.part ? "Pick or type" : "")}
              aria-label={f.label}
              onChange={(e) =>
                setLocal((l) => ({ ...l, [f.key]: e.target.value }))
              }
              onBlur={(e) => commit(f, e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && (e.target as HTMLInputElement).blur()
              }
            />
          </>
        ) : (
          <span
            className={`text-sm leading-tight text-ink-primary ${wide ? "" : "font-mono"}`}
          >
            {local[f.key] ||
              (fallback ? (
                <span className="text-ink-secondary">{fallback}</span>
              ) : (
                <span className="text-ink-muted">—</span>
              ))}
          </span>
        )}
        {changed && (
          <span className="text-[10px] text-warn">was {was || "—"}</span>
        )}
        {photo && (
          <a
            href={photo}
            target="_blank"
            rel="noreferrer"
            className="mt-1 block w-full max-w-[14rem]"
            title="Open the photo"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo}
              alt={`${local[f.key] || fallback} photo`}
              className="aspect-[4/3] w-full rounded border border-line object-cover"
              loading="lazy"
            />
          </a>
        )}
      </label>
    );
  };

  return (
    <section
      className="w-full rounded-md border border-line bg-surface-1 px-3 py-3"
      aria-label={def.label}
    >
      <div className="mb-2 text-center font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-muted">
        {def.label}
      </div>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        {def.fields.filter((f) => !off.includes(f.key)).map(cell)}
      </div>
    </section>
  );
}
