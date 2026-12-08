"use client";

import { useState, useTransition } from "react";
import { createCustomSheet } from "@/app/admin/models/[id]/customActions";
import { btnGhost, btnPrimary } from "./PageHeader";

/** "Create custom setup sheet" (with a confirm when it replaces a PDF sheet). */
export function CustomSheetChoice({ carModelId, replacing = false }: { carModelId: string; replacing?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const go = () => start(() => createCustomSheet(carModelId));

  if (replacing && confirm)
    return (
      <div className="flex w-full flex-wrap items-center gap-2 rounded-md border border-warn/40 bg-warn/5 p-2 text-sm text-ink-secondary">
        <span className="flex-1">
          Switch to a custom sheet? The PDF sheet stops being used. It and anything entered on it stay saved in the database, but won&apos;t show.
        </span>
        <button className={btnPrimary} disabled={pending} onClick={go}>
          {pending ? "Creating…" : "Yes, create custom sheet"}
        </button>
        <button className={btnGhost} onClick={() => setConfirm(false)}>
          Cancel
        </button>
      </div>
    );
  return (
    <button className={replacing ? btnGhost : btnPrimary} disabled={pending} onClick={() => (replacing ? setConfirm(true) : go())}>
      {pending ? "Creating…" : replacing ? "Use a custom sheet instead" : "Create custom setup sheet"}
    </button>
  );
}
