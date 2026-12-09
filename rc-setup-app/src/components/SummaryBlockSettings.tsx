"use client";

import { useState, useTransition } from "react";
import { saveSummaryBlock } from "@/app/admin/models/[id]/actions";
import { BLOCKS, type BlockKey } from "@/lib/summaryBlocks";
import { btnPrimary, input } from "./PageHeader";

type Box = { name: string; label: string | null };

/** Summary layout → Electronics / Tires / Body: show the block, and (PDF sheets) which boxes already hold its values. */
export function SummaryBlockSettings({
  templateId,
  path,
  block,
  boxes,
  initial,
}: {
  templateId: string;
  path: string;
  block: BlockKey;
  boxes: Box[]; // the PDF sheet's boxes; empty for a custom sheet
  initial: { show: boolean; boxes: Record<string, string>; off?: string[] };
}) {
  const def = BLOCKS[block];
  const guess = () =>
    Object.fromEntries(
      def.fields.map((f) => [
        f.key,
        (f.box &&
          boxes.find((b) => f.box!.test(b.name) || f.box!.test(b.label ?? ""))
            ?.name) ||
          "",
      ]),
    );
  const [show, setShow] = useState(initial.show);
  const [picked, setPicked] = useState<Record<string, string>>(
    initial.show ? initial.boxes : guess(),
  );
  const [off, setOff] = useState<string[]>(initial.off ?? []);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (s = show) =>
    start(async () => {
      setMsg(null);
      const r = await saveSummaryBlock(
        templateId,
        block,
        { show: s, boxes: picked, off },
        path,
      );
      setMsg(r.error ?? "Saved.");
    });

  return (
    <div className="rounded-md border border-line bg-surface-0/40 p-3">
      <label className="flex items-center gap-2 text-sm text-ink-primary">
        <input
          type="checkbox"
          checked={show}
          onChange={(e) => {
            setShow(e.target.checked);
            if (!e.target.checked) save(false);
          }}
          className="h-4 w-4 accent-[rgb(var(--accent))]"
        />
        {def.label} on the Summary
      </label>
      <p className="mt-1 text-xs text-ink-muted">
        {def.hint} Shows: {def.fields.map((f) => f.label).join(", ")}.
      </p>
      {show && (
        <div className="mt-3 space-y-3">
          <fieldset>
            <legend className="mb-1 text-xs text-ink-secondary">
              Values to show
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {def.fields.map((f) => (
                <label
                  key={f.key}
                  className="flex items-center gap-1.5 text-sm text-ink-primary"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[rgb(var(--accent))]"
                    checked={!off.includes(f.key)}
                    onChange={(e) =>
                      setOff(
                        e.target.checked
                          ? off.filter((k) => k !== f.key)
                          : [...off, f.key],
                      )
                    }
                    aria-label={`Show ${f.label}`}
                  />
                  {f.label}
                </label>
              ))}
            </div>
          </fieldset>
          {boxes.length > 0 && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {def.fields
                  .filter((f) => !off.includes(f.key))
                  .map((f) => (
                    <label
                      key={f.key}
                      className="block text-xs text-ink-secondary"
                    >
                      {f.label} box on the sheet
                      <select
                        className={`${input} mt-0.5`}
                        value={picked[f.key] ?? ""}
                        onChange={(e) =>
                          setPicked({ ...picked, [f.key]: e.target.value })
                        }
                        aria-label={`${f.label} box`}
                      >
                        <option value="">None: enter it on the Summary</option>
                        {boxes.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.label ? `${b.label} (${b.name})` : b.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
              </div>
              <p className="text-xs text-ink-muted">
                Values in picked boxes show the same on the sheet and the
                Summary.
              </p>
            </>
          )}
          <button
            className={btnPrimary}
            disabled={pending}
            onClick={() => save(true)}
          >
            {pending ? "Saving…" : `Save ${def.label.toLowerCase()}`}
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
