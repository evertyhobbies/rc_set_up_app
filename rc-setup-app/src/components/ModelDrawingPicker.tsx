"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setModelDrawing } from "@/app/admin/models/[id]/drawingActions";
import type { Drawing } from "@/lib/drawing";
import { ModelDrawing } from "./ModelDrawing";
import { input } from "./PageHeader";

/** Which library drawing this chassis's Summary uses (App Setup → Summary drawings keeps the library). */
export function ModelDrawingPicker({
  carModelId,
  current,
  library,
  admin,
}: {
  carModelId: string;
  current: Drawing | null; // what the Summary uses now (maybe borrowed from the family)
  library: { id: string; name: string }[];
  admin: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const picked = current && !current.borrowedFrom ? current.id : "";

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="flex h-28 w-16 items-center justify-center rounded border border-line bg-surface-0 p-1">
        {current ? (
          <div className="h-full w-full">
            <ModelDrawing url={current.url} style={current.style} />
          </div>
        ) : (
          <span className="text-center text-[10px] text-ink-muted">Standard chassis</span>
        )}
      </div>
      <div className="min-w-[14rem] flex-1 space-y-2">
        <select
          className={input}
          value={picked}
          disabled={pending}
          aria-label="Summary drawing"
          onChange={(e) =>
            start(async () => {
              setError(null);
              const r = await setModelDrawing(carModelId, e.target.value || null);
              if (r.error) setError(r.error);
              else router.refresh();
            })
          }
        >
          <option value="">
            {current?.borrowedFrom ? `Same as ${current.borrowedFrom} (${current.name})` : "Standard chassis"}
          </option>
          {library.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-ink-muted">
          {current?.borrowedFrom
            ? "No drawing picked, so it uses its family's. Pick one to give this chassis its own."
            : "Pick a drawing from the library."}{" "}
          {admin && (
            <Link href="/admin/drawings" className="text-accent hover:underline">
              Manage drawings
            </Link>
          )}
        </p>
        {error && <p className="text-sm text-red-300">{error}</p>}
      </div>
    </div>
  );
}
