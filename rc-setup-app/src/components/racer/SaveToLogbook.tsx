"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Saved = { id: string; savedAt: string } | null;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(" AM", "am").replace(" PM", "pm");

/** Save the race event (or a practice day) to your logbook, a permanent copy you can look back on. */
export function SaveToLogbook({ kind, date }: { kind: "race" | "practice"; date?: string }) {
  const [saved, setSaved] = useState<Saved | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setSaved(undefined);
    setMsg(null);
    setError(null);
    const ac = new AbortController();
    fetch(`/api/racer/logbook?kind=${kind}${date ? `&date=${date}` : ""}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setSaved(d.saved ?? null))
      .catch(() => {});
    return () => ac.abort();
  }, [kind, date]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/racer/logbook", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, date }) });
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      setSaved({ id: d.id, savedAt: new Date().toISOString() });
      setMsg(`${d.updated ? "Updated" : "Saved"} ${d.runs} run${d.runs === 1 ? "" : "s"}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const what = kind === "race" ? "event" : "day";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-1 px-3 py-2 text-xs">
      <span className="text-ink-secondary">
        {saved === undefined
          ? "Logbook…"
          : saved
            ? <>In your logbook · saved {when(saved.savedAt)}{msg && <span className="text-accent"> · {msg}</span>}</>
            : `Keep this ${what} for later: results, cars, setups, prep and feedback.`}
      </span>
      {error && <span className="text-red-300">{error}</span>}
      <span className="ml-auto flex items-center gap-2">
        {saved && (
          <Link href={`/events/log/${saved.id}`} className="text-accent">
            View ›
          </Link>
        )}
        <button
          disabled={busy || saved === undefined}
          onClick={save}
          title={saved ? `Save again to pick up anything added since` : undefined}
          className={`rounded-md px-2.5 py-1 font-medium disabled:opacity-40 ${saved ? "border border-accent/60 text-accent" : "bg-accent text-on-accent"}`}
        >
          {busy ? "Saving…" : saved ? "Update" : `Save ${what} to logbook`}
        </button>
      </span>
    </div>
  );
}
