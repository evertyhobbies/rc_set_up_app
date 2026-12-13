"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  approveCatalogPartRequest,
  declineCatalogPartRequest,
  mergeCatalogPartRequest,
} from "@/app/admin/parts-catalog/requestActions";
import { partKind } from "@/lib/partKinds";
import { btnGhost, btnPrimary, input } from "../PageHeader";

export type PartRequest = {
  id: string;
  category: string;
  racer: string;
  submitted: string;
  asSent: { brand: string; name: string };
  suggested: { brand: string; name: string; details: Record<string, string>; notes: string };
  newBrand: boolean; // not a brand everyone's list uses yet
  brands: string[];
  lookAlikes: { id: string; label: string; partNo: string | null; why: string }[];
  examples: string[];
};

/** The review queue: one card per suggested part. */
export function PartRequests({ requests }: { requests: PartRequest[] }) {
  if (!requests.length)
    return (
      <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-secondary">
        No part requests waiting.
      </p>
    );
  return (
    <div className="space-y-4">
      {requests.map((r) => (
        <RequestCard key={r.id} r={r} />
      ))}
    </div>
  );
}

function RequestCard({ r }: { r: PartRequest }) {
  const router = useRouter();
  const kind = partKind(r.category);
  const [v, setV] = useState(r.suggested);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.error) setError(res.error);
      else router.refresh();
    });
  const changed = v.brand !== r.asSent.brand || v.name !== r.asSent.name;
  const brandIsNew = !!v.brand && !r.brands.some((b) => b.toLowerCase() === v.brand.toLowerCase());

  return (
    <section className="rounded-xl border border-line bg-surface-1 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm text-ink-primary">
          <span className="text-ink-muted">{kind?.label ?? r.category} · </span>
          {r.asSent.brand} {r.asSent.name}
        </div>
        <div className="text-xs text-ink-muted">
          from {r.racer}
          {r.submitted ? ` · ${r.submitted}` : ""}
        </div>
      </div>

      {r.lookAlikes.length > 0 && (
        <div className="mb-3 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm">
          <div className="mb-1.5 text-warn">Might already be in everyone&apos;s list:</div>
          <ul className="space-y-1">
            {r.lookAlikes.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-ink-primary">
                  {d.label}
                  {d.partNo ? <span className="text-ink-muted"> · {d.partNo}</span> : null}
                  <span className="ml-2 text-xs text-ink-muted">({d.why})</span>
                </span>
                <button
                  type="button"
                  className="text-xs text-accent hover:underline disabled:opacity-40"
                  disabled={pending}
                  onClick={() => run(() => mergeCatalogPartRequest(r.id, d.id))}
                >
                  Merge into this
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-[11rem_1fr]">
        <div>
          <input
            className={input}
            list={`req-brands-${r.id}`}
            value={v.brand}
            onChange={(e) => setV({ ...v, brand: e.target.value })}
            placeholder="Brand"
            aria-label="Brand"
          />
          <datalist id={`req-brands-${r.id}`}>
            {r.brands.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </div>
        <input
          className={input}
          value={v.name}
          onChange={(e) => setV({ ...v, name: e.target.value })}
          placeholder={kind?.namePlaceholder ?? "Name"}
          aria-label="Name"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {(kind?.fields ?? [])
          .filter((f) => !f.multiline)
          .map((f) => (
            <label key={f.key} className="w-[calc(50%-0.25rem)] text-[11px] text-ink-muted sm:w-36">
              {f.label}
              {f.options ? (
                <select
                  className={`${input} mt-0.5`}
                  value={v.details[f.key] ?? ""}
                  onChange={(e) => setV({ ...v, details: { ...v.details, [f.key]: e.target.value } })}
                >
                  <option value="">—</option>
                  {f.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  className={`${input} mt-0.5`}
                  value={v.details[f.key] ?? ""}
                  onChange={(e) => setV({ ...v, details: { ...v.details, [f.key]: e.target.value } })}
                  placeholder={f.placeholder}
                />
              )}
            </label>
          ))}
      </div>
      <input
        className={`${input} mt-2`}
        value={v.notes}
        onChange={(e) => setV({ ...v, notes: e.target.value })}
        placeholder="Notes (optional)"
        aria-label="Notes"
      />

      <div className="mt-2 space-y-0.5 text-[11px] text-ink-muted">
        {changed && (
          <div>
            Tidied from what was sent: &ldquo;{r.asSent.brand} {r.asSent.name}&rdquo;
          </div>
        )}
        {brandIsNew && <div className="text-warn">New brand: not in everyone&apos;s list yet. Check the spelling.</div>}
        {r.examples.length > 0 && <div>{v.brand} names in the catalog: {r.examples.join(" · ")}</div>}
      </div>

      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={pending || !v.name.trim()}
          onClick={() => run(() => approveCatalogPartRequest(r.id, { ...v, category: r.category }))}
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
            <button
              type="button"
              className={btnGhost}
              disabled={pending}
              onClick={() => run(() => declineCatalogPartRequest(r.id, note))}
            >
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
    </section>
  );
}
