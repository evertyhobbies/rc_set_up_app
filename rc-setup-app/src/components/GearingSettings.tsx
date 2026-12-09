"use client";

import { useState, useTransition } from "react";
import { saveGearing } from "@/app/admin/models/[id]/actions";
import { INTERNAL_BOX, PINION_BOX, SPUR_BOX } from "@/lib/gearing";
import { btnPrimary, input } from "./PageHeader";

type Box = { name: string; label: string | null };

/** Summary layout → Gearing: show pinion, spur, internal ratio and the worked-out FDR on the Summary. */
export function GearingSettings({
  templateId,
  path,
  boxes,
  initial,
}: {
  templateId: string;
  path: string;
  boxes: Box[]; // the PDF sheet's boxes; empty for a custom sheet
  initial: {
    show: boolean;
    pinionBox: string;
    spurBox: string;
    internalBox: string;
    internalDefault: string;
  };
}) {
  const guess = (re: RegExp) =>
    boxes.find((b) => re.test(b.name) || re.test(b.label ?? ""))?.name ?? "";
  const [v, setV] = useState(
    initial.show
      ? initial
      : {
          ...initial,
          pinionBox: guess(PINION_BOX),
          spurBox: guess(SPUR_BOX),
          internalBox: guess(INTERNAL_BOX),
        },
  );
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (next = v) =>
    start(async () => {
      setMsg(null);
      const r = await saveGearing(templateId, next, path);
      setMsg(r.error ?? "Saved.");
    });

  const boxSelect = (
    key: "pinionBox" | "spurBox" | "internalBox",
    label: string,
  ) => (
    <label className="block text-xs text-ink-secondary">
      {label} box on the sheet
      <select
        className={`${input} mt-0.5`}
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
        aria-label={`${label} box`}
      >
        <option value="">None: enter it on the Summary</option>
        {boxes.map((b) => (
          <option key={b.name} value={b.name}>
            {b.label ? `${b.label} (${b.name})` : b.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="rounded-md border border-line bg-surface-0/40 p-3">
      <label className="flex items-center gap-2 text-sm text-ink-primary">
        <input
          type="checkbox"
          checked={v.show}
          onChange={(e) => {
            const next = { ...v, show: e.target.checked };
            setV(next);
            if (!e.target.checked) save(next);
          }}
          className="h-4 w-4 accent-[rgb(var(--accent))]"
        />
        Gearing on the Summary
      </label>
      <p className="mt-1 text-xs text-ink-muted">
        Pinion, spur and internal ratio, with the final drive ratio worked out:
        FDR = (spur ÷ pinion) × internal ratio. On an X4 with a 100T spur and
        42T pinion: (100 ÷ 42) × 1.9 = 4.52.
      </p>
      {v.show && (
        <div className="mt-3 space-y-3">
          <label className="block w-40 text-xs text-ink-secondary">
            Usual internal ratio
            <input
              className={`${input} mt-0.5 font-mono`}
              inputMode="decimal"
              value={v.internalDefault}
              onChange={(e) => setV({ ...v, internalDefault: e.target.value })}
              placeholder="e.g. 1.9"
              aria-label="Usual internal ratio"
            />
          </label>
          {boxes.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {boxSelect("pinionBox", "Pinion")}
              {boxSelect("spurBox", "Spur")}
              {boxSelect("internalBox", "Internal ratio")}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              Pinion, spur and internal ratio are entered in the Gearing block
              under the sheet.
            </p>
          )}
          <p className="text-xs text-ink-muted">
            The usual internal ratio is used when a setup leaves it blank; a
            setup can still enter its own (e.g. after a pulley change).
            {boxes.length > 0 &&
              " Values in picked boxes show the same on the sheet and the Summary."}
          </p>
          <button
            className={btnPrimary}
            disabled={pending}
            onClick={() => save()}
          >
            {pending ? "Saving…" : "Save gearing"}
          </button>
        </div>
      )}
      {msg && (
        <p
          className={`mt-2 text-xs ${msg === "Saved." ? "text-ink-muted" : "text-red-300"}`}
        >
          {msg}
        </p>
      )}
    </div>
  );
}
