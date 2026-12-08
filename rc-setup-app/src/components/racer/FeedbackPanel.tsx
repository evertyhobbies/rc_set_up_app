"use client";

import { useEffect, useState } from "react";
import { BALANCE, FEEL, RATING_BANDS, balanceWords, emptyFeedback, normalizeFeedback, type Feedback, type Scale } from "@/lib/feedback";
import type { PracticeSession } from "@/lib/liverc";

const BAND_COLOR = ["bg-red-400/80", "bg-warn/80", "bg-accent/80", "bg-emerald-400/90"];
const bandOf = (n: number) => RATING_BANDS.findIndex((b) => n >= b.from && n <= b.to);

/** How a practice run felt: 1–10 rating, notes, and handling balance by corner phase. */
export function FeedbackPanel({
  session,
  date,
  onSaved,
  onCancel,
}: {
  session: PracticeSession;
  date: string;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const time = session.timeLabel.replace(/:\d{2}([ap]m)$/, "$1");
  const [saved, setSaved] = useState<Feedback | null | undefined>(undefined);
  const [fb, setFb] = useState<Feedback>(emptyFeedback());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/racer/practice/feedback?session=${session.id}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return setError(d.error);
        setSaved(d.feedback);
        setFb(normalizeFeedback(d.feedback ?? emptyFeedback()));
      })
      .catch(() => {});
    return () => ac.abort();
  }, [session.id]);

  const send = async (method: "POST" | "DELETE") => {
    setBusy(true);
    setError(null);
    try {
      const r =
        method === "POST"
          ? await fetch("/api/racer/practice/feedback", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session, date, feedback: fb }) })
          : await fetch(`/api/racer/practice/feedback?session=${session.id}`, { method });
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const set = (k: keyof Feedback, v: Scale | string) => setFb((x) => ({ ...x, [k]: v }));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-surface-0 p-3">
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-accent/40 bg-surface-1 p-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink-primary">
            Feedback for the <span className="text-accent">{time}</span> run
          </div>
          <div className="text-xs text-ink-muted">{saved === undefined ? "Loading…" : saved ? "Saved feedback for this run." : "How did the car feel?"}</div>
        </div>
        {saved && (
          <button disabled={busy} onClick={() => send("DELETE")} className="text-xs text-ink-muted hover:text-red-300">
            Clear
          </button>
        )}
        <button onClick={onCancel} className="text-xs text-ink-muted hover:text-ink-secondary">
          Cancel
        </button>
        <button disabled={busy || saved === undefined} onClick={() => send("POST")} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface-0 disabled:opacity-40">
          {busy ? "Saving…" : "Save feedback"}
        </button>
      </div>
      {error && <p className="mb-2 text-xs text-red-300">{error}</p>}

      {saved !== undefined && (
        <div className="space-y-3">
          {/* Rating */}
          <section className="rounded-md border border-line bg-surface-1 p-3">
            <h3 className="mb-2 text-sm font-medium text-ink-primary">Rating</h3>
            <div className="flex items-start gap-2">
              <div className="grid flex-1 grid-cols-10 gap-1">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                  const on = fb.rating === n;
                  return (
                    <button
                      key={n}
                      aria-pressed={on}
                      aria-label={`Rating ${n}`}
                      onClick={() => setFb((x) => ({ ...x, rating: x.rating === n ? null : n }))}
                      className={`h-10 rounded font-mono text-sm transition-colors ${
                        on ? `${BAND_COLOR[bandOf(n)]} font-semibold text-surface-0` : "bg-surface-2 text-ink-secondary hover:text-ink-primary"
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
                {RATING_BANDS.map((b, i) => (
                  <div
                    key={b.label}
                    className={`text-center text-[11px] ${fb.rating && bandOf(fb.rating) === i ? "text-ink-primary" : "text-ink-muted"}`}
                    style={{ gridColumn: `${b.from} / ${b.to + 1}` }}
                  >
                    {b.label}
                  </div>
                ))}
              </div>
              <button
                onClick={() => set("rating", null)}
                aria-pressed={fb.rating === null}
                className={`h-10 shrink-0 rounded px-2 text-xs ${fb.rating === null ? "bg-surface-2 text-ink-primary" : "text-ink-muted hover:text-ink-secondary"}`}
              >
                Not rated
              </button>
            </div>
          </section>

          {/* Notes */}
          <section className="rounded-md border border-line bg-surface-1 p-3">
            <h3 className="mb-2 text-sm font-medium text-ink-primary">Notes</h3>
            <textarea
              aria-label="Notes"
              rows={3}
              value={fb.notes}
              onChange={(e) => set("notes", e.target.value.slice(0, 2000))}
              placeholder="What did the car do?"
              className="w-full resize-y rounded-md border border-line bg-surface-0 px-2.5 py-2 text-sm text-ink-primary outline-none focus:border-accent"
            />
          </section>

          {/* Balance */}
          <section className="rounded-md border border-line bg-surface-1 p-3">
            <div className="mb-1 grid grid-cols-[72px_1fr_24px_1fr] items-end text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
              <span />
              <span>Understeer</span>
              <span />
              <span className="text-right">Oversteer</span>
            </div>
            {BALANCE.map(([k, label]) => (
              <ScaleRow
                key={k}
                label={label}
                value={fb[k]}
                onChange={(v) => set(k, v)}
                left="bg-sky-400/80"
                right="bg-warn/80"
                words={balanceWords(fb[k])}
              />
            ))}
          </section>

          {/* Feel */}
          <section className="rounded-md border border-line bg-surface-1 p-3">
            {FEEL.map(([k, label, lo, hi]) => (
              <ScaleRow
                key={k}
                label={label}
                value={fb[k]}
                onChange={(v) => set(k, v)}
                lo={lo}
                hi={hi}
                left="bg-sky-400/80"
                right="bg-warn/80"
                words={fb[k] === null ? null : fb[k] === 0 ? "about right" : `${["slightly", "quite", "very"][Math.abs(fb[k]!) - 1]} ${(fb[k]! < 0 ? lo : hi).toLowerCase()}`}
              />
            ))}
          </section>
          <p className="text-[11px] text-ink-muted">Tap a bar to set it, the dot for neutral; tap the same one again to clear it.</p>
        </div>
      )}
    </div>
  );
}

/** −3…+3 picker: three bars each side (taller = more), a neutral dot in the middle. */
function ScaleRow({
  label,
  value,
  onChange,
  lo,
  hi,
  left,
  right,
  words,
}: {
  label: string;
  value: Scale;
  onChange: (v: Scale) => void;
  lo?: string;
  hi?: string;
  left: string;
  right: string;
  words: string | null;
}) {
  const pick = (v: number) => onChange(value === v ? null : v);
  const H = ["h-2", "h-3", "h-4"]; // by level 1, 2, 3
  const bar = (v: number) => {
    const lvl = Math.abs(v);
    const on = value !== null && Math.sign(value) === Math.sign(v) && Math.abs(value) >= lvl;
    return (
      <button
        key={v}
        type="button"
        aria-label={`${label} ${v > 0 ? "+" : ""}${v}`}
        aria-pressed={value === v}
        onClick={() => pick(v)}
        className="group flex h-8 flex-1 items-end py-1"
      >
        <span className={`block w-full rounded-sm transition-colors ${H[lvl - 1]} ${on ? (v < 0 ? left : right) : "bg-surface-2 group-hover:bg-line"}`} />
      </button>
    );
  };
  return (
    <div className="grid grid-cols-[72px_1fr_24px_1fr] items-center gap-x-1 border-t border-line/60 py-1.5 first:border-0">
      <div className="text-sm text-ink-primary">
        {label}
        {words && <div className="text-[10px] leading-tight text-ink-muted">{words}</div>}
      </div>
      <div>
        {lo && <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">{lo}</div>}
        <div className="flex gap-1">{[-3, -2, -1].map(bar)}</div>
      </div>
      <button
        type="button"
        aria-label={`${label} neutral`}
        aria-pressed={value === 0}
        onClick={() => pick(0)}
        className={`mx-auto h-3 w-3 self-end rounded-full transition-colors ${lo ? "mb-2" : "mb-2"} ${value === 0 ? "bg-ink-primary" : "bg-line hover:bg-ink-muted"}`}
      />
      <div>
        {hi && <div className="text-right text-[10px] font-semibold uppercase tracking-wider text-ink-muted">{hi}</div>}
        <div className="flex gap-1">{[1, 2, 3].map(bar)}</div>
      </div>
    </div>
  );
}
