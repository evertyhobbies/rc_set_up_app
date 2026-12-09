"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { saveValue } from "@/app/cars/[carId]/setups/[setupId]/actions";
import {
  addCustomField,
  deleteCustomField,
  moveCustomField,
  updateCustomField,
  type FieldInput,
} from "@/app/admin/models/[id]/customActions";
import {
  AREA_INFO,
  SUGGESTIONS,
  type Area,
  type CustomArea,
  type CustomField,
  type Wheel,
} from "@/lib/customAreas";
import type { Drawing } from "@/lib/drawing";
import { valueKey, type SheetValues } from "@/lib/sheetValues";
import { ModelDrawing } from "./ModelDrawing";
import { SummaryExtrasView, WithExtras } from "./SummaryBlocks";
import { PickLists } from "./PickLists";
import { pickCategoryFor, pickListId } from "@/lib/catalogPicks";
import { hasExtras, type SummaryExtras } from "@/lib/summaryBlocks";
import { TouringChassis, TOURING_VIEWBOX } from "./outlines/TouringChassis";
import { btnGhost, btnPrimary, input } from "./PageHeader";

type Mode = "build" | "edit" | "view";
type Compare = { label: string; values: SheetValues } | null;
const NONE: SheetValues = {};

/**
 * A custom setup sheet laid out around the model's drawing.
 * build: choose the settings in each area · edit: type the master's values · view: a saved version.
 */
export function CustomSheet({
  mode,
  areas,
  drawing,
  values: initial = NONE,
  setupId,
  path = "",
  compare = null,
  onValuesChange,
  extras = null,
  stackExtras = false,
}: {
  /** Show the extra blocks under the sheet instead of beside it (narrow places like the dashboard) */
  stackExtras?: boolean;
  onValuesChange?: (v: SheetValues) => void;
  /** Gearing / Electronics / Tires / Body under the sheet (edit and view modes) */
  extras?: SummaryExtras | null;
  mode: Mode;
  areas: CustomArea[];
  drawing: Drawing | null;
  values?: SheetValues;
  setupId?: string;
  path?: string;
  compare?: Compare;
}) {
  const [values, setValues] = useState<SheetValues>(initial);
  const [selected, setSelected] = useState<Area>("front");
  const [, start] = useTransition();
  useEffect(() => setValues(initial), [initial]);

  const commit = (fieldId: string, corner: Wheel | null, value: string) => {
    const k = valueKey(fieldId, corner);
    if ((values[k] ?? "") === value) return;
    const next = { ...values, [k]: value };
    setValues(next);
    onValuesChange?.(next);
    if (setupId) start(() => saveValue(setupId, fieldId, corner, value, path));
  };

  const area = (k: Area) => areas.find((a) => a.key === k)!;
  const fa = drawing
    ? drawing.frontAxle * 100
    : (TOURING_VIEWBOX.frontAxleY / TOURING_VIEWBOX.height) * 100;
  const ra = drawing
    ? drawing.rearAxle * 100
    : (TOURING_VIEWBOX.rearAxleY / TOURING_VIEWBOX.height) * 100;
  const aspect = drawing
    ? `${drawing.width} / ${drawing.height}`
    : `${TOURING_VIEWBOX.width} / ${TOURING_VIEWBOX.height}`;

  const cell = (
    f: CustomField,
    corner: Wheel | null,
    align: "center" | "start" | "end" = "center",
  ) => (
    <Cell
      key={f.id + (corner ?? "")}
      field={f}
      corner={corner}
      mode={mode}
      align={align}
      value={values[valueKey(f.id, corner)] ?? ""}
      before={compare ? (compare.values[valueKey(f.id, corner)] ?? "") : null}
      beforeLabel={compare?.label ?? ""}
      onCommit={(v) => commit(f.id, corner, v)}
    />
  );

  // In build mode each area is a clickable box; elsewhere just a wrapper
  const zone = (k: Area, className: string, children: ReactNode) =>
    mode === "build" ? (
      <div
        role="button"
        tabIndex={0}
        aria-label={`Edit ${AREA_INFO[k].label}`}
        aria-pressed={selected === k}
        onClick={() => setSelected(k)}
        onKeyDown={(e) =>
          (e.key === "Enter" || e.key === " ") && setSelected(k)
        }
        className={`cursor-pointer rounded-md border border-dashed p-1.5 transition-colors ${
          selected === k
            ? "border-accent bg-accent/5"
            : "border-line hover:border-accent/50"
        } ${className}`}
      >
        {children}
        {area(k).fields.length === 0 && (
          <div className="py-1 text-center text-[11px] text-ink-muted">
            + {AREA_INFO[k].label}
          </div>
        )}
      </div>
    ) : (
      <div className={className}>{children}</div>
    );

  // Each side column shows the settings for that side: both-sides ones plus left-only (or right-only) ones
  const side = (left: boolean) => {
    const align = left ? "start" : "end";
    const rows: [Area, number, Wheel][] = [
      ["front_wheels", fa, left ? "FL" : "FR"],
      ["middle", (fa + ra) / 2, left ? "L" : "R"],
      ["rear_wheels", ra, left ? "RL" : "RR"],
    ];
    return (
      <div className="relative">
        {rows.map(([k, top, wheel]) => {
          const fields = area(k).fields.filter(
            (f) => f.side === null || (f.side === "left") === left,
          );
          if (!fields.length && mode !== "build") return null;
          return (
            // Stacks start just above the axle line, so settings shared by both sides line up across
            <div
              key={k}
              className="absolute inset-x-0 -translate-y-6"
              style={{ top: `${top}%` }}
            >
              {zone(
                k,
                "flex flex-col gap-1.5",
                <>{fields.map((f) => cell(f, wheel, align))}</>,
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const board = (
    <div className="mx-auto w-full max-w-lg rounded-md border border-line bg-surface-1 px-3 py-3">
      <div className="text-center font-mono text-[10px] font-semibold tracking-[0.2em] text-ink-muted">
        FRONT
      </div>
      {(area("front").fields.length > 0 || mode === "build") &&
        zone(
          "front",
          "mt-1 grid grid-cols-3 gap-x-2 gap-y-2",
          <>{area("front").fields.map((f) => cell(f, null))}</>,
        )}
      <div className="my-3 grid grid-cols-[84px_1fr_84px] gap-x-1">
        {side(true)}
        <div style={{ aspectRatio: aspect }} className="min-h-[200px]">
          {drawing ? (
            <ModelDrawing url={drawing.url} style={drawing.style} />
          ) : (
            <TouringChassis className="h-full w-full" />
          )}
        </div>
        {side(false)}
      </div>
      {(area("rear").fields.length > 0 || mode === "build") &&
        zone(
          "rear",
          "grid grid-cols-3 gap-x-2 gap-y-2",
          <>{area("rear").fields.map((f) => cell(f, null))}</>,
        )}
      <div className="mt-1 text-center font-mono text-[10px] font-semibold tracking-[0.2em] text-ink-muted">
        REAR
      </div>
      {(area("general").fields.length > 0 || mode === "build") &&
        zone(
          "general",
          "mt-3 grid grid-cols-3 gap-x-2 gap-y-2 border-t border-line pt-3",
          <>{area("general").fields.map((f) => cell(f, null))}</>,
        )}
    </div>
  );

  if (mode !== "build")
    return (
      <>
        {mode === "edit" && extras && <PickLists picks={extras.picks} />}
        <WithExtras
          main={board}
          stack={stackExtras}
          side={
            hasExtras(extras) ? (
              <SummaryExtrasView
                extras={extras!}
                values={values}
                editable={mode === "edit"}
                compare={compare}
                onCommit={(fieldId, v) => commit(fieldId, null, v)}
              />
            ) : null
          }
        />
      </>
    );
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      {board}
      <AreaPanel area={area(selected)} />
    </div>
  );
}

function Cell({
  field,
  corner,
  mode,
  align,
  value,
  before,
  beforeLabel,
  onCommit,
}: {
  field: CustomField;
  corner: Wheel | null;
  mode: Mode;
  align: "center" | "start" | "end";
  value: string;
  before: string | null;
  beforeLabel: string;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const items =
    align === "center"
      ? "items-center text-center"
      : align === "start"
        ? "items-start text-left"
        : "items-end text-right";
  const name = `${field.label}${corner ? ` ${corner}` : ""}`;
  // Shock oil, springs, diff… suggest catalog values
  const pick = pickCategoryFor(field.label);
  const box =
    "w-full max-w-[96px] rounded bg-field px-1.5 py-0.5 font-mono text-[14px] text-field-ink outline-none focus:ring-2 focus:ring-accent";

  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${items}`}>
      <span className="text-[10px] font-medium leading-tight text-accent">
        {field.label}
        {field.unit && mode === "edit" && (
          <span className="text-ink-muted"> {field.unit}</span>
        )}
      </span>
      {mode === "edit" ? (
        field.type === "select" ? (
          <select
            aria-label={name}
            className={box}
            value={draft}
            onChange={(e) => (
              setDraft(e.target.value),
              onCommit(e.target.value)
            )}
          >
            <option value="">—</option>
            {field.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <input
            aria-label={name}
            className={`${box} ${align === "center" ? "text-center" : align === "end" ? "text-right" : ""}`}
            value={draft}
            inputMode={field.type === "number" ? "decimal" : "text"}
            list={pick ? pickListId(pick) : undefined}
            onChange={(e) => setDraft(e.target.value.slice(0, 80))}
            onBlur={() => onCommit(draft.trim())}
            onKeyDown={(e) =>
              e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()
            }
          />
        )
      ) : (
        <span className="flex items-baseline gap-0.5 font-mono text-[15px] leading-tight text-ink-primary">
          {mode === "build" ? (
            <span className="text-ink-muted">
              {field.type === "select" ? "▾" : "—"}
            </span>
          ) : (
            value || <span className="text-ink-muted">—</span>
          )}
          {(value || mode === "build") && field.unit && (
            <span className="text-[10px] text-ink-muted">{field.unit}</span>
          )}
        </span>
      )}
      {mode === "edit" && before !== null && before !== value && (
        <button
          type="button"
          onClick={() => (setDraft(before), onCommit(before))}
          title={`Copy ${beforeLabel}'s value`}
          className="rounded border border-warn/40 px-1 font-mono text-[10px] leading-4 text-warn hover:bg-warn/10"
        >
          {beforeLabel} {before || "blank"} ↩
        </button>
      )}
    </div>
  );
}

const TYPE_LABEL = {
  number: "Number",
  text: "Text",
  select: "List of choices",
} as const;
const blank = (): FieldInput => ({
  label: "",
  unit: "",
  type: "number",
  options: [],
  side: null,
});
const SIDE_LABEL = { left: "Left only", right: "Right only" } as const;

function AreaPanel({ area }: { area: CustomArea }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const info = AREA_INFO[area.key];
  const sides = info.wheels.length > 0;
  const have = new Set(area.fields.map((f) => f.label.toLowerCase()));
  const ideas = SUGGESTIONS[area.key].filter(
    ([l]) => !have.has(l.toLowerCase()),
  );

  const run = (
    fn: () => Promise<{ ok?: boolean; error?: string }>,
    after?: () => void,
  ) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else {
        after?.();
        router.refresh();
      }
    });

  return (
    <aside className="rounded-md border border-line bg-surface-1 p-4 lg:sticky lg:top-4">
      <div className="text-sm font-medium text-ink-primary">{info.label}</div>
      <p className="mb-3 text-xs text-ink-muted">
        {info.hint}. Click another area on the drawing to switch.
      </p>

      {area.fields.length === 0 && (
        <p className="mb-3 text-sm text-ink-secondary">No settings here yet.</p>
      )}
      <ul className="mb-3 divide-y divide-line rounded-md border border-line">
        {area.fields.map((f, i) =>
          editing === f.id ? (
            <li key={f.id} className="p-2">
              <FieldForm
                initial={{
                  label: f.label,
                  unit: f.unit ?? "",
                  type: f.type,
                  options: f.options,
                  side: f.side,
                }}
                sides={sides}
                submit="Save"
                pending={pending}
                onSubmit={(v) =>
                  run(
                    () => updateCustomField(f.id, v),
                    () => setEditing(null),
                  )
                }
                onCancel={() => setEditing(null)}
              />
            </li>
          ) : (
            <li
              key={f.id}
              className="flex items-center gap-1 px-2 py-1.5 text-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-ink-primary">
                  {f.label}
                  {f.unit && (
                    <span className="text-ink-muted"> · {f.unit}</span>
                  )}
                </div>
                <div className="truncate text-[11px] text-ink-muted">
                  {f.side && (
                    <span className="text-accent">{SIDE_LABEL[f.side]} · </span>
                  )}
                  {f.type === "select"
                    ? f.options.join(" / ")
                    : TYPE_LABEL[f.type]}
                </div>
              </div>
              {confirm === f.id ? (
                <>
                  <button
                    className="rounded px-1.5 text-xs text-red-300"
                    disabled={pending}
                    onClick={() =>
                      run(
                        () => deleteCustomField(f.id),
                        () => setConfirm(null),
                      )
                    }
                  >
                    Delete
                  </button>
                  <button
                    className="rounded px-1.5 text-xs text-ink-muted"
                    onClick={() => setConfirm(null)}
                  >
                    Keep
                  </button>
                </>
              ) : (
                <>
                  <button
                    aria-label={`Move ${f.label} up`}
                    className="px-1 text-ink-muted hover:text-accent disabled:opacity-20"
                    disabled={pending || i === 0}
                    onClick={() => run(() => moveCustomField(f.id, -1))}
                  >
                    ▲
                  </button>
                  <button
                    aria-label={`Move ${f.label} down`}
                    className="px-1 text-ink-muted hover:text-accent disabled:opacity-20"
                    disabled={pending || i === area.fields.length - 1}
                    onClick={() => run(() => moveCustomField(f.id, 1))}
                  >
                    ▼
                  </button>
                  <button
                    className="px-1.5 text-xs text-ink-secondary hover:text-accent"
                    onClick={() => setEditing(f.id)}
                  >
                    Edit
                  </button>
                  <button
                    className="px-1.5 text-xs text-ink-muted hover:text-red-300"
                    onClick={() => setConfirm(f.id)}
                    title="Deletes its values in the master and saved versions too"
                  >
                    ✕
                  </button>
                </>
              )}
            </li>
          ),
        )}
      </ul>
      {confirm && (
        <p className="mb-3 text-xs text-warn">
          Deleting a setting also removes its values from the master and every
          saved version.
        </p>
      )}

      <div className="mb-1 text-xs font-medium text-ink-secondary">
        Add a setting
      </div>
      <FieldForm
        key={area.key}
        initial={blank()}
        sides={sides}
        submit="Add"
        pending={pending}
        resetOnSubmit
        onSubmit={(v) => run(() => addCustomField(area.sectionId, v))}
      />
      {ideas.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-[11px] text-ink-muted">Quick add</div>
          <div className="flex flex-wrap gap-1.5">
            {ideas.map(([label, unit]) => (
              <button
                key={label}
                disabled={pending}
                onClick={() =>
                  run(() =>
                    addCustomField(area.sectionId, {
                      label,
                      unit: unit ?? "",
                      type: "number",
                      options: [],
                    }),
                  )
                }
                className="rounded-full border border-line px-2 py-0.5 text-xs text-ink-secondary hover:border-accent/50 hover:text-accent"
              >
                + {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </aside>
  );
}

function FieldForm({
  initial,
  sides = false,
  submit,
  pending,
  onSubmit,
  onCancel,
  resetOnSubmit,
}: {
  initial: FieldInput;
  sides?: boolean;
  submit: string;
  pending: boolean;
  onSubmit: (v: FieldInput) => void;
  onCancel?: () => void;
  resetOnSubmit?: boolean;
}) {
  const [v, setV] = useState(initial);
  const [opts, setOpts] = useState(initial.options.join(", "));
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          ...v,
          options: opts
            .split(",")
            .map((o) => o.trim())
            .filter(Boolean),
        });
        if (resetOnSubmit) (setV({ ...blank(), side: v.side }), setOpts(""));
      }}
    >
      <div className="flex gap-2">
        <div className="flex-1">
          <input
            className={input}
            value={v.label}
            onChange={(e) => setV({ ...v, label: e.target.value })}
            placeholder="Name, e.g. Spring"
            aria-label="Setting name"
          />
        </div>
        <div className="w-20">
          <input
            className={input}
            value={v.unit}
            onChange={(e) => setV({ ...v, unit: e.target.value })}
            placeholder="Unit"
            aria-label="Unit"
          />
        </div>
      </div>
      <select
        className={input}
        value={v.type}
        onChange={(e) =>
          setV({ ...v, type: e.target.value as FieldInput["type"] })
        }
        aria-label="Type"
      >
        {Object.entries(TYPE_LABEL).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      {sides && (
        <div
          className="grid grid-cols-3 gap-1 rounded-md border border-line bg-surface-0 p-0.5 text-xs"
          role="radiogroup"
          aria-label="Side"
        >
          {([null, "left", "right"] as const).map((sd) => (
            <button
              key={sd ?? "both"}
              type="button"
              role="radio"
              aria-checked={v.side === sd}
              onClick={() => setV({ ...v, side: sd })}
              className={`rounded px-2 py-1 ${v.side === sd ? "bg-surface-2 font-medium text-ink-primary" : "text-ink-muted hover:text-ink-secondary"}`}
            >
              {sd === null ? "Both sides" : SIDE_LABEL[sd]}
            </button>
          ))}
        </div>
      )}
      {v.type === "select" && (
        <input
          className={input}
          value={opts}
          onChange={(e) => setOpts(e.target.value)}
          placeholder="Choices, separated by commas"
          aria-label="Choices"
        />
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          className={btnPrimary}
          disabled={pending || !v.label.trim()}
        >
          {submit}
        </button>
        {onCancel && (
          <button type="button" className={btnGhost} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
