"use client";

import { requestChassis, withdrawChassisRequest } from "@/app/admin/catalog/chassisRequestActions";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  addModel,
  deleteModel,
  updateModel,
} from "@/app/admin/catalog/actions";
import type { CatalogModel } from "@/lib/catalog";
import { input } from "../PageHeader";

type Res = { ok?: boolean; error?: string };
type Lists = { manufacturers: string[]; types: string[]; scales: string[] };

/** Models: each manufacturer's chassis (X4 '22, X4 '26, …) that racers build their garage cars on. */
export function CatalogModels({
  models,
  isAdmin,
  ...lists
}: Lists & { models: CatalogModel[]; isAdmin: boolean }) {
  const [filter, setFilter] = useState("");
  const groups = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const list = models.filter(
      (m) =>
        !f ||
        `${m.manufacturer} ${m.name} ${m.type} ${m.scale}`
          .toLowerCase()
          .includes(f),
    );
    const by = new Map<string, CatalogModel[]>();
    for (const m of list)
      by.set(m.manufacturer, [...(by.get(m.manufacturer) ?? []), m]);
    return [...by.entries()];
  }, [models, filter]);

  return (
    <div className="space-y-4">
      <AddModel {...lists} isAdmin={isAdmin} />
      <input
        className={input}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter models"
        aria-label="Filter models"
      />
      {groups.map(([m, list]) => (
        <section
          key={m}
          className="overflow-hidden rounded-xl border border-line bg-surface-1"
        >
          <h3 className="flex items-baseline justify-between border-b border-line px-4 py-2 text-sm font-medium text-ink-primary">
            {m}
            <span className="text-xs font-normal text-ink-muted">
              {list.length} model{list.length === 1 ? "" : "s"}
            </span>
          </h3>
          <ul>
            {list.map((x) => (
              <ModelRow key={x.id} m={x} {...lists} />
            ))}
          </ul>
        </section>
      ))}
      {groups.length === 0 && (
        <p className="text-sm text-ink-muted">
          No models{filter ? " match" : " yet"}.
        </p>
      )}
      <p className="text-xs text-ink-muted">
        Open a model to set up its setup sheet, drawing and files.{" "}
        <span className="text-accent">●</span> has a setup sheet. Models with
        cars, setups, a sheet or files can&apos;t be deleted.
      </p>
    </div>
  );
}

function useRun() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });
  return { error, pending, run };
}

const sel = `${input.replace("w-full ", "")} w-auto`;

function ModelFields({
  v,
  set,
  manufacturers,
  types,
  scales,
}: Lists & {
  v: {
    manufacturer: string;
    model: string;
    type: string;
    scale: string;
    downloadsUrl: string;
  };
  set: (p: Partial<typeof v>) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <select
        className={sel}
        value={v.manufacturer}
        onChange={(e) => set({ manufacturer: e.target.value })}
        aria-label="Manufacturer"
      >
        {[...new Set([v.manufacturer, ...manufacturers])]
          .filter(Boolean)
          .map((m) => (
            <option key={m}>{m}</option>
          ))}
      </select>
      <div className="min-w-[9rem] flex-1">
        <input
          className={input}
          value={v.model}
          onChange={(e) => set({ model: e.target.value })}
          placeholder="Model, e.g. X4 '26"
          aria-label="Model name"
        />
      </div>
      <select
        className={sel}
        value={v.type}
        onChange={(e) => set({ type: e.target.value })}
        aria-label="Car type"
      >
        {[...new Set([v.type, ...types])].filter(Boolean).map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      <select
        className={sel}
        value={v.scale}
        onChange={(e) => set({ scale: e.target.value })}
        aria-label="Scale"
      >
        {[...new Set([v.scale, ...scales])].filter(Boolean).map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <div className="w-full">
        <input
          className={input}
          value={v.downloadsUrl}
          onChange={(e) => set({ downloadsUrl: e.target.value })}
          placeholder="Manufacturer downloads page (optional), https://…"
          aria-label="Downloads page"
        />
      </div>
    </div>
  );
}

function AddModel({
  manufacturers,
  types,
  scales,
  isAdmin,
}: Lists & { isAdmin: boolean }) {
  const blank = {
    manufacturer: manufacturers[0] ?? "",
    model: "",
    type: types[0] ?? "",
    scale: scales.includes("1/10") ? "1/10" : (scales[0] ?? ""),
    downloadsUrl: "",
  };
  const [v, setV] = useState(blank);
  const { error, pending, run } = useRun();
  return (
    <form
      className="rounded-xl border border-line bg-surface-1 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => addModel(v),
          () => setV({ ...v, model: "", downloadsUrl: "" }),
        );
      }}
    >
      <div className="mb-2 text-sm font-medium text-ink-primary">
        Add a model
      </div>
      <ModelFields
        v={v}
        set={(p) => setV({ ...v, ...p })}
        manufacturers={manufacturers}
        types={types}
        scales={scales}
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || !v.model.trim()}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-40"
        >
          Add model
        </button>
        <p className="text-xs text-ink-muted">
          Name it the way you&apos;d say it, year included: X4 &apos;26.{" "}
          {isAdmin ? "Every racer can pick it." : "Private to you."} Missing a
          manufacturer, type or scale? Add it in its tab first.
        </p>
      </div>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </form>
  );
}

function ModelRow({
  m,
  manufacturers,
  types,
  scales,
}: Lists & { m: CatalogModel }) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [v, setV] = useState({
    manufacturer: m.manufacturer,
    model: m.name,
    type: m.type,
    scale: m.scale ?? "",
    downloadsUrl: m.downloadsUrl ?? "",
  });
  const { error, pending, run } = useRun();
  const used = m.cars > 0 || m.setups > 0 || m.hasSheet || m.files > 0;

  return (
    <li className="border-b border-line px-4 py-3 last:border-0">
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => updateModel(m.id, v),
              () => setEditing(false),
            );
          }}
        >
          <ModelFields
            v={v}
            set={(p) => setV({ ...v, ...p })}
            manufacturers={manufacturers}
            types={types}
            scales={scales}
          />
          <div className="mt-2 flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
            >
              Save
            </button>
            <button
              type="button"
              className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-secondary"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={m.canEdit ? `/admin/models/${m.id}` : `/files#${m.id}`}
              className="text-base text-ink-primary hover:text-accent"
            >
              {m.name}
              {m.hasSheet && <span className="ml-1.5 text-accent">●</span>}
            </Link>
            <span className="ml-2 text-xs text-ink-muted">
              {m.type}
              {m.scale ? ` · ${m.scale}` : ""}
              {m.cars ? ` · ${m.cars} car${m.cars === 1 ? "" : "s"}` : ""}
              {m.files ? ` · ${m.files} file${m.files === 1 ? "" : "s"}` : ""}
            </span>
            {!m.system && (
              <span className="ml-2 rounded border border-line px-1 py-0.5 font-mono text-[10px] text-ink-muted">
                yours
              </span>
            )}
            {!m.system && m.submittedAt && (
              <span className="ml-1.5 rounded border border-warn/40 px-1 py-0.5 font-mono text-[10px] text-warn">
                suggested · waiting for review
              </span>
            )}
            {!m.system && !m.submittedAt && m.reviewNote && (
              <div className="mt-0.5 text-xs text-ink-muted">Not added to the shared catalog: {m.reviewNote}</div>
            )}
          </div>
          {m.canEdit && (
            <div className="flex items-center gap-3 text-xs">
              {!m.system && (
                <button
                  className="text-accent hover:underline disabled:opacity-40"
                  disabled={pending}
                  title="Ask the admin to add this chassis, its setup sheet and the documents they pick to the shared catalog"
                  onClick={() => run(() => (m.submittedAt ? withdrawChassisRequest(m.id) : requestChassis(m.id)))}
                >
                  {m.submittedAt ? "Withdraw suggestion" : "Suggest for everyone"}
                </button>
              )}
              <button
                className="text-ink-secondary hover:text-accent"
                onClick={() => setEditing(true)}
              >
                Edit
              </button>
              {!used &&
                (confirm ? (
                  <button
                    className="text-red-300"
                    disabled={pending}
                    onClick={() => run(() => deleteModel(m.id))}
                  >
                    Delete {m.name}?
                  </button>
                ) : (
                  <button
                    className="text-ink-muted hover:text-red-300"
                    onClick={() => setConfirm(true)}
                    aria-label={`Delete ${m.name}`}
                  >
                    Delete
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
      {error && <p className="mt-1 text-sm text-red-300">{error}</p>}
    </li>
  );
}
