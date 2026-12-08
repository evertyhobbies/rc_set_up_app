"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Rename a logbook entry, keep notes on it, or delete it. */
export function LogbookHeader({ id, name, notes, savedAt }: { id: string; name: string; notes: string; savedAt: string }) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(name);
  const [text, setText] = useState(notes);
  const [savedNotes, setSavedNotes] = useState(notes);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const patch = async (body: Record<string, string>) => {
    setBusy(true);
    await fetch("/api/racer/logbook", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    setBusy(false);
    router.refresh();
  };

  return (
    <div className="mb-5 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <span>Saved {new Date(savedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
        <span className="ml-auto" />
        {renaming ? (
          <>
            <div className="w-64 max-w-full">
              <input
                aria-label="Name"
                className="w-full rounded-md border border-line bg-surface-0 px-2 py-1 text-sm text-ink-primary outline-none focus:border-accent"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <button disabled={busy || !title.trim()} onClick={async () => (await patch({ name: title }), setRenaming(false))} className="text-accent">
              Save
            </button>
            <button onClick={() => (setRenaming(false), setTitle(name))}>Cancel</button>
          </>
        ) : (
          <button onClick={() => setRenaming(true)} className="hover:text-accent">
            Rename
          </button>
        )}
        {confirm ? (
          <>
            <span className="text-warn">Delete this logbook entry?</span>
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await fetch(`/api/racer/logbook?id=${id}`, { method: "DELETE" });
                router.push("/events");
              }}
              className="text-red-300"
            >
              Delete
            </button>
            <button onClick={() => setConfirm(false)}>Keep</button>
          </>
        ) : (
          <button onClick={() => setConfirm(true)} className="hover:text-red-300">
            Delete
          </button>
        )}
      </div>
      <textarea
        aria-label="Event notes"
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== savedNotes && (setSavedNotes(text), patch({ notes: text }))}
        placeholder="Notes on the event: what worked, what didn't, what to try next time"
        className="w-full resize-y rounded-md border border-line bg-surface-1 px-3 py-2 text-sm text-ink-primary outline-none focus:border-accent"
      />
    </div>
  );
}
