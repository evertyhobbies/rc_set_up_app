"use client";

import { useState, useTransition } from "react";
import { customizeLayout, resetLayout } from "@/app/admin/models/[id]/layoutActions";
import { btnGhost, btnPrimary } from "./PageHeader";

/** A racer's choice for a chassis: the default layout, or their own version of it. */
export function LayoutActions({
  carModelId,
  mine,
  defaultChanged,
  defHasSheet,
}: {
  carModelId: string;
  mine: boolean;
  defaultChanged: boolean;
  defHasSheet: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();

  if (!mine)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink-primary">Default layout</div>
          <p className="text-sm text-ink-secondary">
            {defHasSheet
              ? "Your cars on this chassis use the default sheet and Summary. Customize it to make it yours: add, rename, move or remove boxes, and choose what shows on the Summary. Your values come with it."
              : "No setup sheet has been set up for this chassis yet. Make your own: upload an editable PDF or build a sheet around the car's drawing."}
          </p>
        </div>
        <button className={btnPrimary} disabled={pending} onClick={() => start(() => customizeLayout(carModelId))}>
          {pending ? "Copying…" : defHasSheet ? "Customize for me" : "Make my own sheet"}
        </button>
      </div>
    );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[11px] uppercase tracking-wider text-accent">My version</div>
          <p className="text-sm text-ink-secondary">
            Your own sheet and Summary for this chassis. All your cars on it use this layout; only you see it.
          </p>
        </div>
        {!confirm && (
          <button className={btnGhost} onClick={() => setConfirm(true)}>
            Reset to default
          </button>
        )}
      </div>
      {defaultChanged && !confirm && (
        <p className="rounded border border-warn/40 bg-warn/5 px-3 py-2 text-xs text-warn">
          The default layout has changed since you made your version. Reset to default to get the new one.
        </p>
      )}
      {confirm && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-warn/40 bg-warn/5 p-2 text-sm text-ink-secondary">
          <span className="flex-1">
            Go back to the default? Your layout changes are dropped. Values move back to boxes with the same name on the default.
          </span>
          <button className={btnPrimary} disabled={pending} onClick={() => start(() => resetLayout(carModelId))}>
            {pending ? "Resetting…" : "Yes, reset"}
          </button>
          <button className={btnGhost} onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
