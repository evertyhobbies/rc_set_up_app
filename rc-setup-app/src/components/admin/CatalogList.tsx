"use client";

import { useState, useTransition } from "react";
import {
  addCatalogItem,
  deleteCatalogItem,
  moveCatalogItem,
  renameCatalogItem,
  setManufacturerWebsite,
} from "@/app/admin/catalog/actions";
import type { CatalogItem } from "@/lib/catalog";
import { input } from "../PageHeader";

type Res = { ok?: boolean; error?: string };

/**
 * One lookup list (scales, car types or manufacturers): add, rename, reorder,
 * website (manufacturers) and delete. System entries are editable by the admin;
 * a racer's own additions by them.
 */
export function CatalogList({
  kind,
  one,
  items,
  isAdmin,
  placeholder,
}: {
  kind: "scales" | "types" | "manufacturers";
  one: string;
  items: CatalogItem[];
  isAdmin: boolean;
  placeholder: string;
}) {
  const [name, setName] = useState("");
  const [site, setSite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });

  const system = items.filter((i) => i.system);
  const mine = items.filter((i) => !i.system);
  const isMfr = kind === "manufacturers";

  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap gap-2 rounded-xl border border-line bg-surface-1 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addCatalogItem(kind, name, site), () => {
            setName("");
            setSite("");
          });
        }}
      >
        <div className="min-w-[12rem] flex-1">
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} aria-label={`New ${one}`} />
        </div>
        {isMfr && (
          <div className="min-w-[12rem] flex-1">
            <input className={input} value={site} onChange={(e) => setSite(e.target.value)} placeholder="Website (optional)" aria-label="Website" />
          </div>
        )}
        <button type="submit" disabled={pending || !name.trim()} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-surface-0 disabled:opacity-40">
          Add {one}
        </button>
        <p className="w-full text-xs text-ink-muted">
          {isAdmin ? "You're the admin: what you add goes into the list every racer sees." : "What you add is private to you."}
        </p>
        {error && <p className="w-full text-sm text-red-300">{error}</p>}
      </form>

      <Group title={isAdmin ? "System list" : "Everyone's list"} items={system} kind={kind} isMfr={isMfr} run={run} pending={pending} sortable={isAdmin} />
      {mine.length > 0 && <Group title="Your additions" items={mine} kind={kind} isMfr={isMfr} run={run} pending={pending} sortable />}
    </div>
  );
}

function Group({
  title,
  items,
  kind,
  isMfr,
  run,
  pending,
  sortable,
}: {
  title: string;
  items: CatalogItem[];
  kind: string;
  isMfr: boolean;
  run: (fn: () => Promise<Res>, after?: () => void) => void;
  pending: boolean;
  sortable: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface-1">
      <h3 className="border-b border-line px-4 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">
        {title} · {items.length}
      </h3>
      <ul>
        {items.map((it, i) => (
          <Row key={it.id} it={it} kind={kind} isMfr={isMfr} run={run} pending={pending} first={i === 0} last={i === items.length - 1} sortable={sortable} />
        ))}
        {items.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">Nothing here yet.</li>}
      </ul>
    </section>
  );
}

function Row({
  it,
  kind,
  isMfr,
  run,
  pending,
  first,
  last,
  sortable,
}: {
  it: CatalogItem;
  kind: string;
  isMfr: boolean;
  run: (fn: () => Promise<Res>, after?: () => void) => void;
  pending: boolean;
  first: boolean;
  last: boolean;
  sortable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(it.name);
  const [site, setSite] = useState(it.website ?? "");
  const [confirm, setConfirm] = useState(false);
  const arrow = "flex h-7 w-7 items-center justify-center rounded text-ink-muted hover:bg-surface-2 hover:text-ink-primary disabled:opacity-20";

  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
      {sortable && it.canEdit && (
        <span className="flex flex-col">
          <button className={arrow} disabled={pending || first} onClick={() => run(() => moveCatalogItem(kind, it.id, -1))} aria-label={`Move ${it.name} up`}>
            ▲
          </button>
          <button className={arrow} disabled={pending || last} onClick={() => run(() => moveCatalogItem(kind, it.id, 1))} aria-label={`Move ${it.name} down`}>
            ▼
          </button>
        </span>
      )}

      {editing ? (
        <form
          className="flex min-w-0 flex-1 flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await renameCatalogItem(kind, it.id, name);
              if (r.error || !isMfr) return r;
              return setManufacturerWebsite(it.id, site);
            }, () => setEditing(false));
          }}
        >
          <div className="min-w-[10rem] flex-1">
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" autoFocus />
          </div>
          {isMfr && (
            <div className="min-w-[12rem] flex-1">
              <input className={input} value={site} onChange={(e) => setSite(e.target.value)} placeholder="Website" aria-label="Website" />
            </div>
          )}
          <button type="submit" disabled={pending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface-0">
            Save
          </button>
          <button
            type="button"
            className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-secondary"
            onClick={() => {
              setEditing(false);
              setName(it.name);
              setSite(it.website ?? "");
            }}
          >
            Cancel
          </button>
          {it.models > 0 && name.trim() !== it.name && (
            <p className="w-full text-xs text-warn">Renaming also updates the {it.models} model year{it.models === 1 ? "" : "s"} that use it.</p>
          )}
        </form>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm text-ink-primary">{it.name}</div>
            <div className="truncate text-xs text-ink-muted">
              {it.models ? `${it.models} model year${it.models === 1 ? "" : "s"}` : "Not used yet"}
              {isMfr && it.website && (
                <>
                  {" · "}
                  <a href={it.website} target="_blank" rel="noreferrer" className="hover:text-accent">
                    {it.website.replace(/^https?:\/\//, "").replace(/\/$/, "")} ↗
                  </a>
                </>
              )}
            </div>
          </div>
          {it.canEdit &&
            (confirm ? (
              <span className="flex items-center gap-1 text-xs">
                <button className="rounded px-2 py-1 text-red-300 hover:bg-red-950/40" disabled={pending} onClick={() => run(() => deleteCatalogItem(kind, it.id), () => setConfirm(false))}>
                  Delete
                </button>
                <button className="rounded px-2 py-1 text-ink-muted" onClick={() => setConfirm(false)}>
                  Keep
                </button>
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <button className="rounded px-2 py-1 text-xs text-ink-secondary hover:text-accent" onClick={() => setEditing(true)}>
                  Edit
                </button>
                <button
                  className="rounded px-2 py-1 text-xs text-ink-muted hover:text-red-300 disabled:opacity-30"
                  disabled={it.models > 0}
                  title={it.models > 0 ? "In use by models" : "Delete"}
                  onClick={() => setConfirm(true)}
                >
                  Delete
                </button>
              </span>
            ))}
        </>
      )}
    </li>
  );
}
