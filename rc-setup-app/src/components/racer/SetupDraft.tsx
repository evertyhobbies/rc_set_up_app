"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CustomSheet } from "@/components/CustomSheet";
import type { SummaryExtras } from "@/lib/summaryBlocks";
import type { CustomArea } from "@/lib/customAreas";
import type { Drawing } from "@/lib/drawing";
import type { RunSession } from "@/lib/practicePinTypes";
import type { SetupRef } from "@/lib/practicePinTypes";
import type { SheetValues } from "@/lib/sheetValues";

type Sheet =
  | { custom: true; areas: CustomArea[]; drawing: Drawing | null; values: SheetValues; base: { id: string; label: string } | null; extras?: SummaryExtras | null }
  | { custom: false };

/**
 * New setup for a practice run: the car's sheet filled in from the setup the run started on.
 * Change what you changed on the car, then save it as a new version attached to the run.
 */
export function SetupDraft({
  carId,
  session,
  date,
  baseSetupId,
  versions,
  onSaved,
  onCancel,
}: {
  carId: string;
  session: RunSession;
  date: string;
  baseSetupId: string | null;
  versions: SetupRef[];
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const time = session.timeLabel.replace(/:\d{2}([ap]m)$/, "$1");
  const [from, setFrom] = useState(baseSetupId ?? "");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [draft, setDraft] = useState<SheetValues>({});
  const [name, setName] = useState(
    session.label ? `${session.label} · ${date.slice(5).replace("-", "/")}` : `Practice ${date.slice(5).replace("-", "/")} ${time}`,
  );
  const [updateMaster, setUpdateMaster] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSheet(null);
    setError(null);
    const ac = new AbortController();
    fetch(`/api/racer/practice/sheet?car=${carId}${from ? `&from=${from}` : ""}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return setError(d.error);
        setSheet(d);
        if (d.custom) setDraft(d.values);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [carId, from]);

  const base = sheet?.custom ? sheet.values : {};
  const changed = useMemo(() => {
    const keys = new Set([...Object.keys(base), ...Object.keys(draft)]);
    return [...keys].filter((k) => (base[k] ?? "") !== (draft[k] ?? "")).length;
  }, [base, draft]);
  const baseShort = sheet?.custom && sheet.base ? sheet.base.label.split(" · ")[0] : "before";

  const save = async (withValues: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/racer/practice/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session, date, newVersion: name, ...(withValues ? { values: draft, updateMaster } : {}) }),
      });
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const field = "w-full rounded-md border border-line bg-surface-0 px-2 py-1.5 text-sm text-ink-primary outline-none focus:border-accent";

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-surface-0 p-3">
      <div className="mb-3 space-y-2 rounded-md border border-accent/40 bg-surface-1 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-sm font-medium text-ink-primary">
            New setup for the <span className="text-accent">{time}</span> run
          </div>
          <button onClick={onCancel} className="text-xs text-ink-muted hover:text-ink-secondary">
            Cancel
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-ink-secondary">
            Start from
            <select aria-label="Start from" className={`${field} mt-0.5`} value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Master (current working setup)</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.versionNo} · {v.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-ink-secondary">
            New version name
            <input aria-label="New version name" className={`${field} mt-0.5`} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        {sheet?.custom && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-ink-secondary">
              <input type="checkbox" checked={updateMaster} onChange={(e) => setUpdateMaster(e.target.checked)} className="accent-accent" />
              Also make this the master (your current working setup)
            </label>
            <span className="ml-auto text-xs text-ink-muted">
              {changed ? `${changed} change${changed === 1 ? "" : "s"} from ${baseShort}` : `No changes from ${baseShort} yet`}
            </span>
            <button
              disabled={busy || !name.trim()}
              onClick={() => save(true)}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent disabled:opacity-40"
            >
              {busy ? "Saving…" : "Save & attach"}
            </button>
          </div>
        )}
        {error && <p className="text-xs text-red-300">{error}</p>}
      </div>

      {!sheet ? (
        !error && <p className="text-sm text-ink-muted">Loading the setup sheet…</p>
      ) : !sheet.custom ? (
        <div className="space-y-2 rounded-md border border-line bg-surface-1 p-3 text-sm text-ink-secondary">
          <p>
            This car uses a PDF setup sheet, which can&apos;t be edited here. Update the{" "}
            <Link href={`/garage/${carId}`} className="text-accent">
              master setup
            </Link>
            , then save it as the new version for this run.
          </p>
          <button disabled={busy || !name.trim()} onClick={() => save(false)} className="rounded-md border border-accent/60 px-3 py-1.5 text-sm text-accent disabled:opacity-40">
            {busy ? "Saving…" : "Save master as new version & attach"}
          </button>
        </div>
      ) : (
        <>
          <p className="mb-2 text-xs text-ink-muted">
            Filled in from <span className="text-ink-secondary">{sheet.base?.label ?? "an empty sheet"}</span>. Values you change show the old one in
            orange; tap it to undo.
          </p>
          <CustomSheet
            key={from}
            mode="edit"
            areas={sheet.areas}
            drawing={sheet.drawing}
            values={sheet.values}
            compare={{ label: baseShort, values: sheet.values }}
            onValuesChange={setDraft}
            extras={sheet.extras ?? null}
            stackExtras
          />
        </>
      )}
    </div>
  );
}
