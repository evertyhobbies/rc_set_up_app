"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { loadIntoMaster } from "@/app/garage/[id]/actions";
import { btnDanger, btnGhost } from "./PageHeader";

type V = { id: string; versionNo: number; name: string };

/** Pick a saved version to compare with the master; copy single values from the sheet, or load all of it. */
export function CompareBar({ garageCarId, path, versions, current }: { garageCarId: string; path: string; versions: V[]; current: string | null }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const v = versions.find((x) => x.id === current);
  if (!versions.length) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-1 px-3 py-2 text-sm">
      <span className="text-ink-secondary">Compare with</span>
      <div className="w-64 max-w-full">
        <select
          aria-label="Compare with version"
          className="w-full rounded-md border border-line bg-surface-0 px-2 py-1.5 text-sm text-ink-primary"
          value={current ?? ""}
          onChange={(e) => (setConfirm(false), router.push(e.target.value ? `${path}?view=summary&compare=${e.target.value}` : `${path}?view=summary`))}
        >
          <option value="">Nothing</option>
          {versions.map((x) => (
            <option key={x.id} value={x.id}>
              v{x.versionNo} · {x.name}
            </option>
          ))}
        </select>
      </div>
      {v &&
        (confirm ? (
          <>
            <span className="text-xs text-warn">Replace every master value with v{v.versionNo}&apos;s?</span>
            <button className={btnDanger} disabled={pending} onClick={() => start(() => loadIntoMaster(garageCarId, v.id))}>
              {pending ? "Loading…" : "Yes, load all"}
            </button>
            <button className={btnGhost} onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <span className="text-xs text-ink-muted">Tap an orange v{v.versionNo} value to copy it, or</span>
            <button className={btnGhost} onClick={() => setConfirm(true)}>
              Load all of v{v.versionNo}
            </button>
          </>
        ))}
    </div>
  );
}
