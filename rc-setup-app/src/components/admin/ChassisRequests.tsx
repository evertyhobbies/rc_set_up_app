"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveChassisRequest, declineChassisRequest } from "@/app/admin/catalog/chassisRequestActions";
import { FILE_KINDS } from "@/lib/fileKinds";
import { btnGhost, btnPrimary, input } from "../PageHeader";

type Doc = { id: string; kind: string; title: string; hasFile: boolean; url: string | null };
export type ChassisRequest = {
  id: string;
  racer: string;
  submitted: string;
  sent: { manufacturer: string; model: string; type: string; scale: string; downloadsUrl: string };
  hasSheet: boolean;
  cars: number;
  files: Doc[];
  lookAlikes: string[]; // shared chassis that may be the same one
};
export type DocRequest = Doc & { chassis: string; racer: string; submitted: string };
type Lists = { manufacturers: string[]; types: string[]; scales: string[] };

const open = (d: Doc) => (d.hasFile ? `/api/files/${d.id}` : (d.url ?? "#"));

export function ChassisRequests({ requests, docs, ...lists }: { requests: ChassisRequest[]; docs: DocRequest[] } & Lists) {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Chassis</h2>
        {requests.length ? (
          <div className="space-y-4">
            {requests.map((r) => (
              <ChassisCard key={r.id} r={r} {...lists} />
            ))}
          </div>
        ) : (
          <Empty>No chassis waiting.</Empty>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">Documents for shared chassis</h2>
        {docs.length ? (
          <ul className="divide-y divide-line/60 rounded-xl border border-line bg-surface-1">
            {docs.map((d) => (
              <DocRow key={d.id} d={d} />
            ))}
          </ul>
        ) : (
          <Empty>No documents waiting.</Empty>
        )}
      </section>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-secondary">{children}</p>
  );
}

function useAct() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else router.refresh();
    });
  return { error, pending, run };
}

function Picker({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  const isNew = !!value && !options.some((o) => o.toLowerCase() === value.toLowerCase());
  return (
    <label className="text-[11px] text-ink-muted">
      {label}
      <input className={`${input} mt-0.5`} list={`req-${label}`} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={`req-${label}`}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      {isNew && <span className="text-warn">New {label.toLowerCase()}: it&apos;ll be added to the shared list</span>}
    </label>
  );
}

function ChassisCard({ r, manufacturers, types, scales }: { r: ChassisRequest } & Lists) {
  const [v, setV] = useState(r.sent);
  const [keep, setKeep] = useState<string[]>(r.files.map((f) => f.id));
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const { error, pending, run } = useAct();
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });

  return (
    <div className="rounded-xl border border-line bg-surface-1 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm text-ink-primary">
          {r.sent.manufacturer} {r.sent.model}
          <span className="ml-2 text-xs text-ink-muted">
            {r.hasSheet ? "has a setup sheet" : "no setup sheet yet"}
            {r.cars ? ` · ${r.cars} car${r.cars === 1 ? "" : "s"} on it` : ""}
          </span>
        </div>
        <div className="text-xs text-ink-muted">
          from {r.racer}
          {r.submitted ? ` · ${r.submitted}` : ""}
        </div>
      </div>

      {r.lookAlikes.length > 0 && (
        <p className="mb-3 rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
          Might already be in the shared catalog: {r.lookAlikes.join(" · ")}. If it&apos;s the same chassis, decline and tell
          the racer to build on that one.
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Picker label="Manufacturer" value={v.manufacturer} options={manufacturers} onChange={(x) => set({ manufacturer: x })} />
        <label className="text-[11px] text-ink-muted">
          Model
          <input className={`${input} mt-0.5`} value={v.model} onChange={(e) => set({ model: e.target.value })} placeholder="X4 '26" />
        </label>
        <Picker label="Type" value={v.type} options={types} onChange={(x) => set({ type: x })} />
        <Picker label="Scale" value={v.scale} options={scales} onChange={(x) => set({ scale: x })} />
        <label className="text-[11px] text-ink-muted sm:col-span-2">
          Manufacturer&apos;s downloads page
          <input className={`${input} mt-0.5`} value={v.downloadsUrl} onChange={(e) => set({ downloadsUrl: e.target.value })} placeholder="https://…" />
        </label>
      </div>

      <div className="mt-3">
        <div className="mb-1 text-[11px] text-ink-muted">
          Documents to share with it {r.files.length ? "(unticked ones stay the racer's own)" : ""}
        </div>
        {r.files.length ? (
          <ul className="space-y-1">
            {r.files.map((f) => (
              <li key={f.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={keep.includes(f.id)}
                  onChange={(e) => setKeep(e.target.checked ? [...keep, f.id] : keep.filter((k) => k !== f.id))}
                  aria-label={`Share ${f.title}`}
                />
                <span className="w-28 shrink-0 font-mono text-[10px] uppercase text-ink-muted">{FILE_KINDS[f.kind] ?? f.kind}</span>
                <a href={open(f)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-ink-primary hover:text-accent">
                  {f.title}
                  {!f.hasFile && " ↗"}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-ink-muted">None.</p>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={pending}
          onClick={() => run(() => approveChassisRequest(r.id, { ...v, keepFileIds: keep }))}
        >
          {pending ? "Saving…" : "Approve for everyone"}
        </button>
        {declining ? (
          <>
            <input
              className={`${input} min-w-[12rem] flex-1`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why (shown to the racer)"
              aria-label="Decline note"
              autoFocus
            />
            <button type="button" className={btnGhost} disabled={pending} onClick={() => run(() => declineChassisRequest(r.id, note))}>
              Decline
            </button>
            <button type="button" className="text-xs text-ink-muted" onClick={() => setDeclining(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className={btnGhost} onClick={() => setDeclining(true)}>
            Decline…
          </button>
        )}
      </div>
    </div>
  );
}

function DocRow({ d }: { d: DocRequest }) {
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const { error, pending, run } = useAct();
  const post = (body: object) => async () => {
    const res = await fetch(`/api/files/${d.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok ? {} : { error: (await res.json().catch(() => ({}))).error ?? "That didn't save" };
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <span className="w-28 shrink-0 font-mono text-[10px] uppercase text-ink-muted">{FILE_KINDS[d.kind] ?? d.kind}</span>
      <div className="min-w-0 flex-1">
        <a href={open(d)} target="_blank" rel="noreferrer" className="block truncate text-sm text-ink-primary hover:text-accent">
          {d.title}
          {!d.hasFile && " ↗"}
        </a>
        <div className="text-[11px] text-ink-muted">
          {d.chassis} · from {d.racer}
          {d.submitted ? ` · ${d.submitted}` : ""}
        </div>
      </div>
      <button className="text-xs font-medium text-accent hover:underline disabled:opacity-40" disabled={pending} onClick={() => run(post({ approve: true }))}>
        Approve for everyone
      </button>
      {!declining && (
        <button className="text-xs text-ink-muted hover:text-red-300" onClick={() => setDeclining(true)}>
          Decline…
        </button>
      )}
      {declining && (
        <span className="flex w-full items-center gap-2">
          <input
            className={`${input} flex-1 py-1 text-xs`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why (the racer sees this; it stays in their list)"
            aria-label={`Why decline ${d.title}`}
            autoFocus
          />
          <button className="text-xs text-red-300" disabled={pending} onClick={() => run(post({ decline: true, note }))}>
            Decline
          </button>
          <button className="text-xs text-ink-muted" onClick={() => setDeclining(false)}>
            Cancel
          </button>
        </span>
      )}
      {error && <p className="w-full text-sm text-red-300">{error}</p>}
    </li>
  );
}
