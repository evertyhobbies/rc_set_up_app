"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RunSession } from "@/lib/practicePinTypes";
import { emptyPrep, normalizePrep, type AxlePrep, type PartPick, type Prep } from "@/lib/prep";
import { GlueBands, SauceLanes } from "./TirePrep";

type Opt = { id: string; label: string; usage?: string | null };
type Loaded = { prep: Prep | null; previous: { prep: Prep; at: string | null; date: string; label?: string | null } | null; parts: { tires: Opt[]; sauce: Opt[] } };

const timeOf = (at: string | null, date: string, label?: string | null) => {
  if (label) return label;
  if (!at) return date;
  const d = new Date(at);
  const t = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).toLowerCase().replace(" ", "");
  return at.slice(0, 10) === date ? `the ${t} run` : `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${t}`;
};

/** Tire prep for one practice run: tires, sauce lanes, sidewall glue, soak and tire warmers. */
export function PrepPanel({
  session,
  date,
  onSaved,
  onCancel,
}: {
  session: RunSession;
  date: string;
  onSaved: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const time = session.timeLabel.replace(/:\d{2}([ap]m)$/, "$1");
  const [data, setData] = useState<Loaded | null>(null);
  const [prep, setPrep] = useState<Prep>(emptyPrep());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/racer/practice/prep?session=${session.id}&tx=${session.transponder}&at=${session.at ?? `${date}T00:00:00`}${session.eventId ? `&event=${session.eventId}&seq=${session.seq ?? ""}` : ""}`, { signal: ac.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return setError(d.error);
        setData(d);
        setPrep(normalizePrep(d.prep ?? d.previous?.prep ?? emptyPrep()));
      })
      .catch(() => {});
    return () => ac.abort();
  }, [session, date]);

  const setAxle = (k: "front" | "rear", patch: Partial<AxlePrep>) => setPrep((p) => ({ ...p, [k]: { ...p[k], ...patch } }));

  const send = async (method: "POST" | "DELETE") => {
    setBusy(true);
    setError(null);
    try {
      const r =
        method === "POST"
          ? await fetch("/api/racer/practice/prep", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session, date, prep }) })
          : await fetch(`/api/racer/practice/prep?session=${session.id}`, { method });
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const field = "w-full rounded-md border border-line bg-surface-0 px-2 py-1.5 text-sm text-ink-primary outline-none focus:border-accent";
  const numField = `${field} font-mono`;
  const partSelect = (label: string, value: PartPick, options: Opt[], onChange: (p: PartPick) => void) => (
    <label className="block text-xs text-ink-secondary">
      {label}
      <select
        aria-label={label}
        className={`${field} mt-0.5`}
        value={value?.id ?? ""}
        onChange={(e) => onChange(options.find((o) => o.id === e.target.value) ?? null)}
      >
        <option value="">—</option>
        {value && !options.some((o) => o.id === value.id) && <option value={value.id}>{value.label} (no longer in the catalog)</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-surface-0 p-3">
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-accent/40 bg-surface-1 p-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink-primary">
            Tire prep for the <span className="text-accent">{time}</span> run
          </div>
          <div className="text-xs text-ink-muted">
            {!data
              ? "Loading…"
              : copied && data.previous
                ? `Copied from ${timeOf(data.previous.at, date, data.previous.label)}. Save to keep it.`
                : data.prep
                ? "Saved prep for this run."
                : data.previous
                  ? `Filled in from ${timeOf(data.previous.at, date, data.previous.label)}. Change what's different and save.`
                  : "No earlier prep to start from."}
          </div>
        </div>
        {data?.previous && (
          <button
            disabled={busy}
            onClick={() => {
              setPrep(normalizePrep(data.previous!.prep));
              setCopied(true);
            }}
            title={`Fill this form with the prep from ${timeOf(data.previous.at, date, data.previous.label)}`}
            className="rounded-md border border-accent/60 px-2.5 py-1.5 text-xs text-accent hover:bg-accent/10"
          >
            Copy previous
          </button>
        )}
        {data?.prep && (
          <button disabled={busy} onClick={() => send("DELETE")} className="text-xs text-ink-muted hover:text-red-300">
            Clear
          </button>
        )}
        <button onClick={onCancel} className="text-xs text-ink-muted hover:text-ink-secondary">
          Cancel
        </button>
        <button disabled={busy || !data} onClick={() => send("POST")} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent disabled:opacity-40">
          {busy ? "Saving…" : "Save prep"}
        </button>
      </div>
      {error && <p className="mb-2 text-xs text-red-300">{error}</p>}

      {data && (
        <div className="space-y-3">
          <Section title="Tires">
            <div className="grid gap-2 sm:grid-cols-2">
              {partSelect("Front tires", prep.front.tire, data.parts.tires, (tire) => setAxle("front", { tire }))}
              {partSelect("Rear tires", prep.rear.tire, data.parts.tires, (tire) => setAxle("rear", { tire }))}
            </div>
            {data.parts.tires.length === 0 && <NoParts what="tires" tab="tires" />}
          </Section>

          <Section title="Tire sauce" hint="Same sauce front and rear · tap the lanes you sauced">
            <div className="max-w-md space-y-2">
              {partSelect("Sauce", prep.sauce, data.parts.sauce, (sauce) => setPrep((p) => ({ ...p, sauce })))}
              {(() => {
                const usage = data.parts.sauce.find((o) => o.id === prep.sauce?.id)?.usage;
                return usage ? (
                  <details className="rounded border-l-2 border-accent/40 bg-surface-2/50 px-2 py-1 text-xs text-ink-secondary">
                    <summary className="cursor-pointer text-[11px] text-accent">Details &amp; when to use</summary>
                    <p className="mt-1 whitespace-pre-line">{usage}</p>
                  </details>
                ) : null;
              })()}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(["front", "rear"] as const).map((k) => (
                <div key={k} className="text-center">
                  <div className="mb-1 text-xs text-ink-secondary">{k === "front" ? "Front" : "Rear"}</div>
                  <div className="flex justify-center">
                    <SauceLanes label={k === "front" ? "Front" : "Rear"} value={prep[k].lanes} onChange={(lanes) => setAxle(k, { lanes })} />
                  </div>
                </div>
              ))}
            </div>
            {data.parts.sauce.length === 0 && <NoParts what="tire sauces" tab="sauce" />}
          </Section>

          <Section title="Sidewall glue" hint="Tap the 1 mm bands glued, from the outside edge in">
            <div className="grid grid-cols-2 gap-3">
              {(["front", "rear"] as const).map((k) => (
                <div key={k} className="text-center">
                  <div className="mb-1 text-xs text-ink-secondary">
                    {k === "front" ? "Front" : "Rear"}
                    <span className="ml-1 text-ink-muted">
                      {prep[k].glue.some(Boolean)
                        ? `· ${prep[k].glue.map((g, i) => (g ? i + 1 : null)).filter(Boolean).join(", ")} mm`
                        : "· none"}
                    </span>
                  </div>
                  <div className="flex justify-center">
                    <GlueBands label={k === "front" ? "Front" : "Rear"} value={prep[k].glue} onChange={(glue) => setAxle(k, { glue })} />
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Soak & warmers">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="text-xs text-ink-secondary">
                Soak time (min)
                <input
                  aria-label="Soak time"
                  inputMode="decimal"
                  className={`${numField} mt-0.5`}
                  value={prep.soakMin ?? ""}
                  onChange={(e) => setPrep({ ...prep, soakMin: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d.]/g, "")) })}
                />
              </label>
              <label className="flex items-end gap-2 pb-2 text-sm text-ink-primary">
                <input type="checkbox" aria-label="Tire warmer used" checked={prep.warmer} onChange={(e) => setPrep({ ...prep, warmer: e.target.checked })} className="h-4 w-4 accent-accent" />
                Tire warmer
              </label>
              {prep.warmer && (
                <>
                  <label className="text-xs text-ink-secondary">
                    Warming time (min)
                    <input
                      aria-label="Warming time"
                      inputMode="decimal"
                      className={`${numField} mt-0.5`}
                      value={prep.warmMin ?? ""}
                      onChange={(e) => setPrep({ ...prep, warmMin: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d.]/g, "")) })}
                    />
                  </label>
                  <label className="text-xs text-ink-secondary">
                    Warming temp (°F)
                    <input
                      aria-label="Warming temp"
                      inputMode="decimal"
                      className={`${numField} mt-0.5`}
                      value={prep.warmTemp ?? ""}
                      onChange={(e) => setPrep({ ...prep, warmTemp: e.target.value === "" ? null : Number(e.target.value.replace(/[^\d.]/g, "")) })}
                    />
                  </label>
                </>
              )}
            </div>
            <input
              aria-label="Prep notes"
              className={`${field} mt-2`}
              value={prep.notes}
              onChange={(e) => setPrep({ ...prep, notes: e.target.value })}
              placeholder="Notes (optional): wipe time, cleaner, how they felt"
            />
          </Section>
        </div>
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-line bg-surface-1 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-ink-primary">{title}</h3>
        {hint && <span className="text-[11px] text-ink-muted">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function NoParts({ what, tab }: { what: string; tab: string }) {
  return (
    <p className="mt-2 text-xs text-ink-muted">
      Add your {what} in{" "}
      <Link href={`/admin/parts-catalog?cat=${tab}`} className="text-accent">
        App Setup → Parts catalog
      </Link>{" "}
      to pick them here.
    </p>
  );
}
