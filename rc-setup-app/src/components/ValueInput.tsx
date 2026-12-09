"use client";

import { pickCategoryFor, pickListId } from "@/lib/catalogPicks";
import { useState, useTransition } from "react";
import { RenderField } from "@/lib/getSetupData";
import { saveValue } from "@/app/cars/[carId]/setups/[setupId]/actions";

export function ValueInput({
  field,
  setupId,
  corner,
  path,
  stacked = false,
  label,
  size = "lg",
}: {
  field: RenderField;
  setupId: string;
  corner?: "FL" | "FR" | "RL" | "RR";
  path: string;
  stacked?: boolean;
  label?: string;
  size?: "lg" | "sm";
}) {
  const raw = corner ? field.values[corner] : field.values.value;
  const [value, setValue] = useState(
    raw === null || raw === undefined ? "" : String(raw),
  );
  const [isPending, startTransition] = useTransition();

  function commit(next: string) {
    setValue(next);
    startTransition(() => {
      saveValue(setupId, field.id, corner ?? null, next, path);
    });
  }

  const displayLabel = label ?? field.label;
  // Shock oil, springs, diff… suggest catalog values (needs a text box, as "C2.6" isn't a number)
  const pick = pickCategoryFor(field.label);
  const list = pick ? pickListId(pick) : undefined;
  const boxType = field.type === "number" && !pick ? "number" : "text";

  // On/off box imported from a PDF sheet — stores the PDF's "on" value or nothing
  if (field.type === "checkbox") {
    const onValue = field.options?.[0] ?? "Yes";
    const on = value !== "";
    const toggle = (
      <button
        type="button"
        onClick={() => commit(on ? "" : onValue)}
        style={{ opacity: isPending ? 0.6 : 1 }}
        className={`rounded px-2 py-0.5 font-mono text-[13px] ${on ? "bg-accent text-on-accent" : "border border-line text-ink-muted"}`}
      >
        {on ? "✓" : "—"}
      </button>
    );
    return stacked ? (
      <div className="flex flex-col items-center gap-0.5">
        <span className="text-[11px] font-medium text-accent">
          {displayLabel}
        </span>
        {toggle}
      </div>
    ) : (
      <div className="flex items-baseline justify-between py-1.5">
        <span className="text-[13px] text-ink-secondary">{displayLabel}</span>
        {toggle}
      </div>
    );
  }

  if (stacked) {
    const valueTextClass = size === "sm" ? "text-base" : "text-2xl";
    const labelTextClass = size === "sm" ? "text-[11px]" : "text-[13px]";
    const blockPad = size === "sm" ? "px-1.5 py-0.5" : "px-2.5 py-1";
    const stackedInputClass = `bg-field text-field-ink text-center font-mono ${valueTextClass} rounded-md ${blockPad} outline-none focus:ring-2 focus:ring-accent placeholder:text-field-ink/40`;

    return (
      <div className="flex flex-col items-center gap-0.5">
        <span className={`${labelTextClass} font-medium text-accent`}>
          {displayLabel}
        </span>
        {field.type === "select" ? (
          <select
            value={value}
            onChange={(e) => commit(e.target.value)}
            className={`bg-field text-field-ink font-mono ${valueTextClass} rounded-md ${blockPad} outline-none focus:ring-2 focus:ring-accent text-center`}
          >
            <option value="">—</option>
            {(field.options ?? []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : (
          <span className="flex items-baseline gap-1">
            <input
              type={boxType}
              list={list}
              inputMode={field.type === "number" ? "decimal" : "text"}
              value={value}
              placeholder="—"
              onChange={(e) => setValue(e.target.value)}
              onBlur={(e) => commit(e.target.value)}
              className={stackedInputClass}
              style={{
                opacity: isPending ? 0.6 : 1,
                width: `${Math.max(value.length, 2) + 3}ch`,
              }}
            />
            {field.unit && (
              <span className="text-xs text-ink-muted">{field.unit}</span>
            )}
          </span>
        )}
      </div>
    );
  }

  const inputClass =
    "w-20 bg-field text-field-ink text-right font-mono text-[15px] rounded px-1.5 py-0.5 outline-none focus:ring-2 focus:ring-accent placeholder:text-field-ink/40";

  return (
    <div className="flex items-baseline justify-between py-1.5">
      <label className="text-[13px] text-ink-secondary">{displayLabel}</label>
      <span className="flex items-baseline gap-1">
        {field.type === "select" ? (
          <select
            value={value}
            onChange={(e) => commit(e.target.value)}
            className="bg-field text-field-ink font-mono text-[15px] rounded px-1.5 py-0.5 outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="">—</option>
            {(field.options ?? []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : (
          <input
            type={boxType}
            list={list}
            inputMode={field.type === "number" ? "decimal" : "text"}
            value={value}
            placeholder="—"
            onChange={(e) => setValue(e.target.value)}
            onBlur={(e) => commit(e.target.value)}
            className={inputClass}
            style={{ opacity: isPending ? 0.6 : 1 }}
          />
        )}
        {field.unit && (
          <span className="text-[11px] text-ink-muted">{field.unit}</span>
        )}
      </span>
    </div>
  );
}
