"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { saveEvent, saveTrack, updateTransponder } from "@/app/racer/actions";
import type { Entry, LrEvent, Track } from "@/lib/liverc";
import { btnGhost, input } from "../PageHeader";

type Settings = {
  trackSlug: string | null;
  trackName: string | null;
  eventId: string | null;
  eventName: string | null;
  eventDate: string | null;
};
type Tx = {
  id: string;
  number: string;
  classLabel: string | null;
  carModelId: string | null;
  active: boolean;
  brand: string | null;
};
type Model = { id: string; label: string };

const card = "rounded-md border border-line bg-surface-1 p-4";
const h2 = "mb-1 text-sm font-medium text-ink-primary";
const hint = "text-xs text-ink-muted";

export function TimingSettings({
  settings,
  txs,
  models,
}: {
  settings: Settings;
  txs: Tx[];
  models: Model[];
}) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);

  useEffect(() => {
    setEntries(null);
    setEntryError(null);
    if (!settings.trackSlug || !settings.eventId) return;
    const ac = new AbortController();
    fetch(
      `/api/liverc/entries?track=${settings.trackSlug}&event=${settings.eventId}`,
      { signal: ac.signal },
    )
      .then((r) => r.json())
      .then((d) => (d.error ? setEntryError(d.error) : setEntries(d.entries)))
      .catch(() => {});
    return () => ac.abort();
  }, [settings.trackSlug, settings.eventId]);

  return (
    <div className="space-y-4">
      <TrackSection settings={settings} />
      {settings.trackSlug && <EventSection settings={settings} />}
      <TransponderSection
        txs={txs}
        models={models}
        entries={entries}
        entryError={entryError}
        hasEvent={!!settings.eventId}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

function ActivityBadge({ a }: { a: Track["activity"] }) {
  if (!a) return null;
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${
        a === "racing" ? "bg-accent/15 text-accent" : "bg-warn/15 text-warn"
      }`}
    >
      {a === "racing" ? "Racing now" : "Practice now"}
    </span>
  );
}

function TrackSection({ settings }: { settings: Settings }) {
  const [open, setOpen] = useState(!settings.trackSlug);
  const [q, setQ] = useState("");
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/liverc/tracks?q=${encodeURIComponent(q)}`, {
        signal: ac.signal,
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.error) setError(d.error);
          else {
            setError(null);
            setTracks(d.tracks);
            setTotal(d.total);
          }
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [q, open]);

  return (
    <section className={card}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className={h2}>Track</h2>
          {settings.trackSlug ? (
            <div className="text-sm text-ink-secondary">
              <span className="text-ink-primary">{settings.trackName}</span>{" "}
              <span className="font-mono text-xs text-ink-muted">
                {settings.trackSlug}.liverc.com
              </span>
            </div>
          ) : (
            <p className={hint}>Pick the LiveRC track you&apos;re racing at.</p>
          )}
        </div>
        {settings.trackSlug && (
          <div className="flex shrink-0 gap-2">
            <a
              href={`https://${settings.trackSlug}.liverc.com/`}
              target="_blank"
              rel="noreferrer"
              className={btnGhost}
            >
              LiveRC ↗
            </a>
            <button className={btnGhost} onClick={() => setOpen((o) => !o)}>
              {open ? "Cancel" : "Change"}
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-2">
          <input
            className={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tracks, or paste a LiveRC link"
            aria-label="Search LiveRC tracks"
            autoFocus
          />
          {error && <p className="text-sm text-red-300">{error}</p>}
          {!tracks && !error && (
            <p className={hint}>Loading tracks from LiveRC…</p>
          )}
          {tracks && (
            <>
              <p className={hint}>
                {q
                  ? `${total} match${total === 1 ? "" : "es"}`
                  : "Tracks active right now come first"}
                {total > tracks.length ? `, showing ${tracks.length}` : ""}
              </p>
              <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-md border border-line">
                {tracks.map((t) => (
                  <li key={t.slug}>
                    <button
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          const r = await saveTrack(t.slug, t.name);
                          if (r.ok) {
                            setOpen(false);
                            setQ("");
                          }
                        })
                      }
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2 ${
                        t.slug === settings.trackSlug ? "bg-accent/5" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm text-ink-primary">
                          {t.name}
                        </div>
                        <div className="truncate text-xs text-ink-muted">
                          {t.event ?? "No event"}
                          {t.ago ? ` · ${t.ago}` : ""}
                        </div>
                      </div>
                      <ActivityBadge a={t.activity} />
                    </button>
                  </li>
                ))}
                {tracks.length === 0 && (
                  <li className="px-3 py-3 text-sm text-ink-muted">
                    No tracks match.
                  </li>
                )}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

function EventSection({ settings }: { settings: Settings }) {
  const [events, setEvents] = useState<LrEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    setEvents(null);
    setError(null);
    const ac = new AbortController();
    fetch(`/api/liverc/events?track=${settings.trackSlug}`, {
      signal: ac.signal,
    })
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setEvents(d.events)))
      .catch(() => {});
    return () => ac.abort();
  }, [settings.trackSlug]);

  const shown = events ? (showAll ? events : events.slice(0, 6)) : [];
  const fmt = (d: string | null) =>
    d
      ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "";

  return (
    <section className={card}>
      <h2 className={h2}>Race event</h2>
      <p className={`${hint} mb-3`}>
        LiveRC doesn&apos;t mark which event is today, so pick yours. Open
        practice uses the track only, no event needed.
      </p>
      {error && <p className="text-sm text-red-300">{error}</p>}
      {!events && !error && <p className={hint}>Loading events…</p>}
      {events && (
        <div className="space-y-1.5">
          {events.length === 0 && (
            <p className={hint}>This track has no events on LiveRC yet.</p>
          )}
          {shown.map((e) => {
            const on = e.id === settings.eventId;
            return (
              <button
                key={e.id}
                disabled={pending}
                onClick={() =>
                  start(
                    async () =>
                      void (await saveEvent(
                        on ? null : e.id,
                        on ? null : e.name,
                        on ? null : e.date,
                      )),
                  )
                }
                className={`flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors ${
                  on
                    ? "border-accent bg-accent/10"
                    : "border-line bg-surface-2 hover:border-accent/40"
                }`}
              >
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full border ${on ? "border-accent bg-accent" : "border-ink-muted"}`}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink-primary">
                    {e.name}
                  </div>
                  <div className="text-xs text-ink-muted">
                    {fmt(e.date)} · {e.entries} entries · {e.drivers} drivers
                  </div>
                </div>
              </button>
            );
          })}
          {events.length > 6 && (
            <button
              className="pt-1 text-xs text-accent"
              onClick={() => setShowAll((s) => !s)}
            >
              {showAll
                ? "Show fewer"
                : `Show older events (${events.length - 6} more)`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

function TransponderSection({
  txs,
  models,
  entries,
  entryError,
  hasEvent,
}: {
  txs: Tx[];
  models: Model[];
  entries: Entry[] | null;
  entryError: string | null;
  hasEvent: boolean;
}) {
  const byTx = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries ?? [])
      m.set(e.transponder, [...(m.get(e.transponder) ?? []), e]);
    return m;
  }, [entries]);

  return (
    <section className={card}>
      <div className="flex items-start justify-between gap-3">
        <h2 className={h2}>Transponders</h2>
        <Link href="/admin/transponders" className="shrink-0 text-xs text-accent">
          Add or edit in Admin ›
        </Link>
      </div>
      <p className={`${hint} mb-3`}>
        Tick the transponders you&apos;re running: they find your heats and practice on LiveRC. Set the car each one is in.
      </p>
      {entryError && (
        <p className="mb-2 text-sm text-red-300">
          Couldn&apos;t load the entry list: {entryError}
        </p>
      )}
      <div className="space-y-2">
        {txs.map((t) => (
          <TxRow
            key={t.id}
            t={t}
            models={models}
            found={byTx.get(t.number)}
            checking={hasEvent && !entries && !entryError}
            hasEvent={hasEvent}
          />
        ))}
        {txs.length === 0 && (
          <p className="text-sm text-ink-secondary">
            No transponders yet.{" "}
            <Link href="/admin/transponders" className="text-accent">
              Add them in Admin
            </Link>
            .
          </p>
        )}
      </div>
    </section>
  );
}

function ModelSelect({
  value,
  onChange,
  models,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  models: Model[];
}) {
  return (
    <select
      className={`${input} sm:w-48`}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label="Car"
    >
      <option value="">No car linked</option>
      {models.map((m) => (
        <option key={m.id} value={m.id}>
          {m.label}
        </option>
      ))}
    </select>
  );
}

function TxRow({ t, models, found, checking, hasEvent }: { t: Tx; models: Model[]; found?: Entry[]; checking: boolean; hasEvent: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(t.active);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: boolean }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
    });

  return (
    <div className={`rounded-md border border-line bg-surface-2 p-3 ${active ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => {
              const v = e.target.checked;
              setActive(v);
              run(() => updateTransponder(t.id, { active: v }));
            }}
            className="h-4 w-4 accent-accent"
            aria-label={`Use ${t.number} for timing`}
          />
          <span className="min-w-0">
            <span className="block text-sm text-ink-primary">{t.classLabel || "No alias"}</span>
            <span className="block font-mono text-xs text-ink-muted">
              {t.brand ? `${t.brand} · ` : ""}
              {t.number}
            </span>
          </span>
        </label>
        <div className="ml-auto">
          <ModelSelect value={t.carModelId} models={models} onChange={(v) => run(() => updateTransponder(t.id, { carModelId: v }, new Date().toLocaleDateString("en-CA")))} />
        </div>
      </div>
      {active && (
        <div className="mt-2 text-xs">
          {!hasEvent ? (
            <span className="text-ink-muted">Pick an event to check your entries.</span>
          ) : checking ? (
            <span className="text-ink-muted">Checking the entry list…</span>
          ) : found?.length ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {found.map((e) => (
                <span key={e.className} className="text-ink-secondary">
                  <span className="text-accent">●</span> {e.className} · #{e.carNo} · {e.driver}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-warn">Not in this event&apos;s entry list</span>
          )}
        </div>
      )}
      {error && <p className="mt-1 text-sm text-red-300">{error}</p>}
    </div>
  );
}
