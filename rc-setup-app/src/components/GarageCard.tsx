"use client";

import { useState, type ReactNode } from "react";
import { GarageCarEditor } from "./GarageCarEditor";

/** A Garage car card with an Edit toggle; the read-only body comes from the server page. */
export function GarageCard({
  editor,
  title,
  sub,
  children,
}: {
  editor: Omit<Parameters<typeof GarageCarEditor>[0], "onClose">;
  title: ReactNode;
  sub: ReactNode;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex flex-col rounded-xl border border-line bg-surface-1 p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-ink-muted">{sub}</div>
          {title}
        </div>
        {!editing && (
          <button
            onClick={() => setEditing(true)}
            className="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs text-ink-secondary hover:border-accent/40 hover:text-accent"
          >
            Edit
          </button>
        )}
      </div>
      {editing ? <GarageCarEditor {...editor} onClose={() => setEditing(false)} /> : children}
    </div>
  );
}
