"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteCatalogPart,
  importCatalogParts,
  saveCatalogPart,
  type CatalogPartInput,
  type ImportResult,
} from "@/app/admin/catalog/partsActions";
import {
  requestCatalogPart,
  withdrawCatalogPartRequest,
} from "@/app/admin/parts-catalog/requestActions";
import {
  aiPrompt,
  parseCatalogCsv,
  templateCsv,
  toCsv,
} from "@/lib/catalogCsv";
import { PART_KINDS, partKind, type PartKind } from "@/lib/partKinds";
import { input } from "../PageHeader";
import { PhotoCropper } from "../PhotoCropper";
import { resizeImage } from "@/lib/resizeImage";
import { partPhotoUrl } from "@/lib/catalogPicks";
import { matchPhotos, type PhotoMatch } from "@/lib/photoMatch";

export type CatalogItem = CatalogPartInput & {
  id: string;
  system: boolean;
  canEdit: boolean;
  photoV?: number | null;
  submittedAt?: string | null; // suggested for everyone's list, waiting for an admin
  reviewNote?: string | null; // the admin's note when they declined it
};

const field = input;
const fieldAuto = `${input.replace("w-full ", "")} w-auto`;

function download(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/csv;charset=utf-8" }),
  );
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: name,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** App setup → Parts catalog: the pre-filled parts setups pick from, by category, with bulk CSV upload. */
export function CatalogParts({
  items,
  category,
  isAdmin,
}: {
  items: CatalogItem[];
  category: string;
  isAdmin: boolean;
}) {
  const kind = partKind(category) ?? PART_KINDS[0];
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of items) m.set(p.category, (m.get(p.category) ?? 0) + 1);
    return m;
  }, [items]);
  const list = items.filter((p) => p.category === kind.key);
  const shown = list.filter((p) => {
    const f = filter.trim().toLowerCase();
    return (
      !f ||
      [p.brand, p.name, ...Object.values(p.details), p.notes]
        .join(" ")
        .toLowerCase()
        .includes(f)
    );
  });
  const byBrand = [
    ...shown.reduce(
      (m, p) =>
        m.set(p.brand || "No brand", [
          ...(m.get(p.brand || "No brand") ?? []),
          p,
        ]),
      new Map<string, CatalogItem[]>(),
    ),
  ];

  return (
    <div className="space-y-4">
      <BulkTools
        items={items}
        onDone={() => router.refresh()}
        isAdmin={isAdmin}
      />

      {list.some((p) => p.canEdit) && (
        <BulkPhotos
          kindLabel={kind.label}
          parts={list.filter((p) => p.canEdit)}
          onDone={() => router.refresh()}
        />
      )}

      <nav
        className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface-1 p-1"
        aria-label="Part categories"
      >
        {PART_KINDS.map((k) => (
          <a
            key={k.key}
            href={`/admin/parts-catalog?cat=${k.key}`}
            aria-current={k.key === kind.key ? "page" : undefined}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-center text-sm ${
              k.key === kind.key
                ? "bg-surface-2 font-medium text-ink-primary"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {k.label}
            <span className="ml-1.5 text-xs text-ink-muted">
              {counts.get(k.key) ?? 0}
            </span>
          </a>
        ))}
      </nav>

      <div className="rounded-xl border border-line bg-surface-1 p-4">
        <div className="mb-2 text-sm font-medium text-ink-primary">
          Add a {kind.one}
        </div>
        <PartFields
          key={kind.key}
          kind={kind}
          initial={null}
          onSaved={() => router.refresh()}
        />
        <p className="mt-2 text-xs text-ink-muted">
          {isAdmin
            ? "Everyone's setups can pick it."
            : "Only you see parts you add here. Use Suggest for everyone on one to ask for it to join everyone's list."}
        </p>
      </div>

      {list.length > 6 && (
        <input
          className={field}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={`Filter ${kind.label.toLowerCase()}`}
          aria-label="Filter"
        />
      )}

      {byBrand.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-secondary">
          No {kind.label.toLowerCase()} in the catalog yet.
        </p>
      ) : (
        byBrand.map(([brand, ps]) => (
          <section
            key={brand}
            className="overflow-hidden rounded-xl border border-line bg-surface-1"
          >
            <h3 className="border-b border-line px-4 py-2 text-sm font-medium text-ink-primary">
              {brand}{" "}
              <span className="text-xs font-normal text-ink-muted">
                · {ps.length}
              </span>
            </h3>
            <ul>
              {ps.map((p) => (
                <Row
                  key={p.id}
                  p={p}
                  kind={kind}
                  canSuggest={!isAdmin}
                  onSaved={() => router.refresh()}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function Row({
  p,
  kind,
  canSuggest,
  onSaved,
}: {
  p: CatalogItem;
  kind: PartKind;
  canSuggest: boolean; // a racer's own part can be suggested for everyone's list
  onSaved: () => void;
}) {
  const [merged, setMerged] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const chips = kind.fields
    .filter((f) => !f.multiline && p.details[f.key])
    .map((f) =>
      f.suffix && /^[\d.]+$/.test(p.details[f.key])
        ? p.details[f.key] + f.suffix
        : p.details[f.key],
    );
  return (
    <li className="border-b border-line px-4 py-3 last:border-0">
      {editing ? (
        <PartFields
          kind={kind}
          initial={p}
          onSaved={() => {
            setEditing(false);
            onSaved();
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <PartPhoto p={p} onSaved={onSaved} onError={setError} />
            <div className="min-w-0">
              <div className="text-sm text-ink-primary">
                {p.name}
                {!p.system && (
                  <span className="ml-2 rounded border border-line px-1 font-mono text-[10px] text-ink-muted">
                    yours
                  </span>
                )}
                {!p.system && p.submittedAt && (
                  <span className="ml-1.5 rounded border border-warn/40 px-1 font-mono text-[10px] text-warn">
                    suggested · waiting for review
                  </span>
                )}
              </div>
              {chips.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {chips.map((c, i) => (
                    <span
                      key={i}
                      className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] text-ink-secondary"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              )}
              {(p.notes ||
                kind.fields.some((f) => f.multiline && p.details[f.key])) && (
                <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                  {[
                    ...kind.fields
                      .filter((f) => f.multiline)
                      .map((f) => p.details[f.key]),
                    p.notes,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          </div>
          {p.canEdit && (
            <div className="flex items-center gap-3 text-xs">
              {canSuggest && !p.system && (
                <button
                  className="text-accent hover:underline disabled:opacity-40"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      setError(null);
                      const r = p.submittedAt
                        ? await withdrawCatalogPartRequest(p.id)
                        : await requestCatalogPart(p.id);
                      if (r.error) return setError(r.error);
                      if (r.mergedInto) setMerged(r.mergedInto);
                      onSaved();
                    })
                  }
                >
                  {p.submittedAt ? "Withdraw suggestion" : "Suggest for everyone"}
                </button>
              )}
              <button
                className="text-ink-secondary hover:text-accent"
                onClick={() => setEditing(true)}
              >
                Edit
              </button>
              {confirm ? (
                <button
                  className="text-red-300"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await deleteCatalogPart(p.id);
                      if (r.error) setError(r.error);
                      else onSaved();
                    })
                  }
                >
                  Delete?
                </button>
              ) : (
                <button
                  className="text-ink-muted hover:text-red-300"
                  onClick={() => setConfirm(true)}
                  aria-label={`Delete ${p.name}`}
                >
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {!p.system && !p.submittedAt && p.reviewNote && (
        <p className="mt-1 text-xs text-ink-muted">Not added to everyone&apos;s list: {p.reviewNote}</p>
      )}
      {merged && (
        <p className="mt-1 text-xs text-ink-secondary">
          Already in everyone&apos;s list as {merged}, so yours now uses that one.
        </p>
      )}
      {error && <p className="mt-1 text-sm text-red-300">{error}</p>}
    </li>
  );
}

/**
 * A part's reference photo (4:3): a thumbnail that opens the full photo, and for those who can edit it,
 * add / change / remove. Saves straight away.
 */
function PartPhoto({
  p,
  onSaved,
  onError,
}: {
  p: CatalogItem;
  onSaved: () => void;
  onError: (e: string | null) => void;
}) {
  const [cropping, setCropping] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const url = p.photoV ? partPhotoUrl(p.id, p.photoV) : null;
  const send = async (init: RequestInit) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/catalog/parts/${p.id}/photo`, init);
      if (!res.ok)
        return onError(
          ((await res.json().catch(() => ({}))) as { error?: string }).error ??
            "The photo didn't save",
        );
      onSaved();
    } finally {
      setBusy(false);
    }
  };
  if (cropping)
    return (
      <div className="w-[17rem] shrink-0">
        <PhotoCropper
          src={cropping}
          aspect={4 / 3}
          outWidth={800}
          hint="Drag to place the part; zoom to fill the window."
          onDone={(crop) => {
            setCropping(null);
            send({
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                image: crop.dataUrl,
                width: crop.width,
                height: crop.height,
              }),
            });
          }}
          onCancel={() => setCropping(null)}
        />
      </div>
    );
  if (!url && !p.canEdit) return null;
  return (
    <div className="flex w-20 shrink-0 flex-col items-center gap-1">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" title="Open the photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={`${p.brand} ${p.name}`}
            loading="lazy"
            className="aspect-[4/3] w-20 rounded border border-line object-cover"
          />
        </a>
      ) : null}
      {p.canEdit && (
        <div className="flex flex-wrap justify-center gap-x-2 text-[11px]">
          <label
            className={`cursor-pointer text-ink-secondary hover:text-accent ${
              url
                ? ""
                : "flex aspect-[4/3] w-20 items-center justify-center rounded border border-dashed border-line text-center"
            }`}
          >
            {busy ? "Saving…" : url ? "Change" : "Add photo"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label={`Photo of ${p.brand} ${p.name}`}
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  setCropping((await resizeImage(file, 2000)).dataUrl);
                } catch (err) {
                  onError(
                    err instanceof Error
                      ? err.message
                      : "Couldn't read that photo",
                  );
                }
              }}
            />
          </label>
          {url && (
            <button
              type="button"
              className="text-ink-muted hover:text-red-300"
              disabled={busy}
              onClick={() => send({ method: "DELETE" })}
            >
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Add or edit one catalog part (fields per category from lib/partKinds). */
function PartFields({
  kind,
  initial,
  onSaved,
  onCancel,
}: {
  kind: PartKind;
  initial: CatalogItem | null;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const blank: CatalogPartInput = {
    category: kind.key,
    brand: "",
    name: "",
    details: {},
    notes: "",
  };
  const [v, setV] = useState<CatalogPartInput>(
    initial ? { ...initial, notes: initial.notes ?? "" } : blank,
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const auto = useRef(new Set<string>());
  const setDetail = (k: string, val: string) =>
    setV((x) => {
      auto.current.delete(k);
      const details = { ...x.details, [k]: val };
      for (const [fk, fv] of Object.entries(kind.fill?.(k, val) ?? {}))
        if (!details[fk] || auto.current.has(fk)) {
          details[fk] = fv;
          if (fv) auto.current.add(fk);
        }
      return { ...x, details };
    });
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await saveCatalogPart(initial?.id ?? null, v);
          if (r.error) return setError(r.error);
          if (!initial) {
            auto.current.clear();
            setV({ ...blank, brand: v.brand });
          }
          onSaved();
        });
      }}
    >
      <div className="flex flex-wrap gap-2">
        <div className="w-full sm:w-44">
          <input
            className={field}
            list={`catbrands-${kind.key}`}
            value={v.brand}
            onChange={(e) => setV({ ...v, brand: e.target.value })}
            placeholder="Brand"
            aria-label="Brand"
          />
          <datalist id={`catbrands-${kind.key}`}>
            {kind.brands.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </div>
        <div className="min-w-[12rem] flex-1">
          <input
            className={field}
            value={v.name}
            onChange={(e) => setV({ ...v, name: e.target.value })}
            placeholder={kind.namePlaceholder}
            aria-label="Name"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {kind.fields
          .filter((f) => !f.multiline)
          .map((f) => (
            <div
              key={f.key}
              className={
                f.width === "md"
                  ? "w-full sm:w-44"
                  : "w-[calc(50%-0.25rem)] sm:w-32"
              }
            >
              {f.options ? (
                <select
                  className={`${fieldAuto} w-full`}
                  value={v.details[f.key] ?? ""}
                  onChange={(e) => setDetail(f.key, e.target.value)}
                  aria-label={f.label}
                >
                  <option value="">{f.placeholder}</option>
                  {f.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  className={field}
                  value={v.details[f.key] ?? ""}
                  onChange={(e) => setDetail(f.key, e.target.value)}
                  placeholder={f.placeholder}
                  aria-label={f.label}
                />
              )}
            </div>
          ))}
      </div>
      {kind.fields
        .filter((f) => f.multiline)
        .map((f) => (
          <textarea
            key={f.key}
            className={`${field} min-h-[60px]`}
            value={v.details[f.key] ?? ""}
            onChange={(e) => setDetail(f.key, e.target.value)}
            placeholder={f.placeholder}
            aria-label={f.label}
          />
        ))}
      <div className="flex flex-wrap gap-2">
        <input
          className={`${field} min-w-[12rem] flex-1`}
          value={v.notes}
          onChange={(e) => setV({ ...v, notes: e.target.value })}
          placeholder="Notes (optional)"
          aria-label="Notes"
        />
        <button
          type="submit"
          disabled={pending || !v.name.trim()}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-40"
        >
          {initial ? "Save" : `Add ${kind.one}`}
        </button>
        {onCancel && (
          <button
            type="button"
            className="rounded-md border border-line px-3 py-2 text-sm text-ink-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-300">{error}</p>}
    </form>
  );
}

/** Template, export, AI prompt and CSV upload with a preview before anything is saved. */
function BulkTools({
  items,
  onDone,
  isAdmin,
}: {
  items: CatalogItem[];
  onDone: () => void;
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [parsed, setParsed] = useState<ReturnType<
    typeof parseCatalogCsv
  > | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const allErrors = [
    ...(parsed?.errors ?? []),
    ...(preview?.errors ?? []),
  ].sort((a, b) => a.line - b.line);
  const btn =
    "rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40";

  return (
    <div className="rounded-xl border border-line bg-surface-1">
      <button
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-ink-primary"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span>
          Bulk upload{" "}
          <span className="ml-2 text-xs text-ink-muted">
            CSV template · export · upload
          </span>
        </span>
        <span className="text-ink-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line px-4 py-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5 text-ink-secondary">
            <li>
              Download the template (or export what&apos;s here to add to it).
            </li>
            <li>
              Paste it into an AI chat with the instructions below and ask for
              the products you want, e.g. &quot;all Xray XLP springs&quot;.
            </li>
            <li>
              Upload the CSV it gives back. You&apos;ll see what will be added
              or updated before anything is saved.
            </li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <button
              className={btn}
              onClick={() =>
                download("parts-catalog-template.csv", templateCsv())
              }
            >
              Download template
            </button>
            <button
              className={btn}
              onClick={() => download("parts-catalog.csv", toCsv(items))}
            >
              Export catalog ({items.length})
            </button>
            <button
              className={btn}
              onClick={async () => {
                await navigator.clipboard.writeText(aiPrompt()).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? "Copied" : "Copy AI instructions"}
            </button>
          </div>
          <details className="text-xs text-ink-muted">
            <summary className="cursor-pointer">
              Show the AI instructions
            </summary>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-surface-0 p-2 font-mono text-[11px] text-ink-secondary">
              {aiPrompt()}
            </pre>
          </details>

          <label className={`${btn} inline-block cursor-pointer`}>
            {fileName ? `Upload another CSV` : "Upload CSV"}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Upload catalog CSV"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setFileName(f.name);
                setDone(null);
                const p = parseCatalogCsv(await f.text());
                setParsed(p);
                setPreview(null);
                if (p.parts.length)
                  start(async () =>
                    setPreview(await importCatalogParts(p.parts, true)),
                  );
              }}
            />
          </label>

          {parsed && (
            <div
              className="rounded-md border border-line bg-surface-2 p-3"
              aria-live="polite"
            >
              <div className="font-medium text-ink-primary">{fileName}</div>
              {pending && !preview ? (
                <p className="text-ink-muted">Checking…</p>
              ) : done ? (
                <p className="text-ink-primary">
                  Saved: {done.added} added, {done.updated} updated
                  {done.unchanged ? `, ${done.unchanged} already there` : ""}.
                </p>
              ) : preview ? (
                <>
                  <p className="text-ink-secondary">
                    {preview.added} new · {preview.updated} updated ·{" "}
                    {preview.unchanged} already the same
                    {allErrors.length ? ` · ${allErrors.length} skipped` : ""}
                  </p>
                  <button
                    className="mt-2 rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-on-accent disabled:opacity-40"
                    disabled={pending || preview.added + preview.updated === 0}
                    onClick={() =>
                      start(async () => {
                        const r = await importCatalogParts(parsed.parts, false);
                        setDone(r);
                        onDone();
                      })
                    }
                  >
                    Import {preview.added + preview.updated} part
                    {preview.added + preview.updated === 1 ? "" : "s"}
                  </button>
                  <p className="mt-1 text-xs text-ink-muted">
                    Rows match existing parts by category, brand, name and part
                    #; matches update, the rest are added
                    {isAdmin ? " for everyone" : " to your own catalog"}.
                  </p>
                </>
              ) : null}
              {allErrors.length > 0 && (
                <ul className="mt-2 max-h-40 overflow-auto text-xs text-red-300">
                  {allErrors.map((e, i) => (
                    <li key={i}>
                      Line {e.line}: {e.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Fit a photo inside a 4:3 frame (nothing cut off), filling the edges with the photo's own corner colour. */
async function fitPhoto(file: File, outW = 800, outH = 600) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const c = document.createElement("canvas");
  c.width = outW;
  c.height = outH;
  const g = c.getContext("2d")!;
  // Background: average of the four corner pixels (white for studio shots)
  const probe = document.createElement("canvas");
  probe.width = bmp.width;
  probe.height = bmp.height;
  const pg = probe.getContext("2d")!;
  pg.drawImage(bmp, 0, 0);
  const px = [
    [0, 0],
    [bmp.width - 1, 0],
    [0, bmp.height - 1],
    [bmp.width - 1, bmp.height - 1],
  ].map(([x, y]) => pg.getImageData(x, y, 1, 1).data);
  const avg = (i: number) =>
    Math.round(px.reduce((a, d) => a + d[i], 0) / px.length);
  g.fillStyle = `rgb(${avg(0)},${avg(1)},${avg(2)})`;
  g.fillRect(0, 0, outW, outH);
  const sc = Math.min(outW / bmp.width, outH / bmp.height);
  const w = bmp.width * sc,
    h = bmp.height * sc;
  g.drawImage(bmp, (outW - w) / 2, (outH - h) / 2, w, h);
  bmp.close();
  let dataUrl = c.toDataURL("image/webp", 0.85);
  if (!dataUrl.startsWith("data:image/webp"))
    dataUrl = c.toDataURL("image/jpeg", 0.85);
  return { dataUrl, width: outW, height: outH };
}

/**
 * Many photos at once: files named by part # ("PRM158015.jpg", "…__zr-0015-07.jpg") or brand + name are
 * matched to this category's parts, previewed, then saved one by one.
 */
function BulkPhotos({
  kindLabel,
  parts,
  onDone,
}: {
  kindLabel: string;
  parts: CatalogItem[];
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [replace, setReplace] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
    failed: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const matches: PhotoMatch<CatalogItem>[] = useMemo(
    () =>
      matchPhotos(
        files.map((f) => f.name),
        parts,
      ),
    [files, parts],
  );
  const toSave = matches.filter(
    (m) => m.part && !m.problem && (replace || !m.part.photoV),
  );
  const unmatched = matches.filter((m) => !m.part || m.problem);
  const withPhoto = matches.filter(
    (m) => m.part && !m.problem && m.part.photoV,
  ).length;
  const missing = parts.filter(
    (p) => !p.photoV && !matches.some((m) => m.part?.id === p.id && !m.problem),
  );

  const run = async () => {
    setBusy(true);
    const failed: string[] = [];
    setProgress({ done: 0, total: toSave.length, failed });
    for (const [i, m] of toSave.entries()) {
      const file = files.find((f) => f.name === m.file)!;
      try {
        const img = await fitPhoto(file);
        const res = await fetch(`/api/catalog/parts/${m.part!.id}/photo`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image: img.dataUrl,
            width: img.width,
            height: img.height,
          }),
        });
        if (!res.ok)
          failed.push(
            `${m.file}: ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? res.status}`,
          );
      } catch (e) {
        failed.push(
          `${m.file}: ${e instanceof Error ? e.message : "couldn't read it"}`,
        );
      }
      setProgress({ done: i + 1, total: toSave.length, failed: [...failed] });
    }
    setBusy(false);
    setFiles([]);
    onDone();
  };

  return (
    <div className="rounded-xl border border-line bg-surface-1">
      <button
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-ink-primary"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span>
          Bulk photos{" "}
          <span className="ml-2 text-xs text-ink-muted">
            {kindLabel} · match files by part # or name
          </span>
        </span>
        <span className="text-ink-muted">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-line px-4 py-3 text-sm">
          <p className="text-ink-secondary">
            Name each photo with the part # (e.g. <code>PRM158015.jpg</code> or{" "}
            <code>protoform__p63-x-lite__prm158015.jpg</code>) or the brand and
            name. Photos are fitted into the 4:3 frame without cutting anything
            off.
          </p>
          <label className="inline-block cursor-pointer rounded-md border border-line px-3 py-1.5 text-ink-primary hover:border-accent/40">
            Choose photos…
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              aria-label="Bulk photos"
              onChange={(e) => {
                setFiles([...(e.target.files ?? [])]);
                setProgress(null);
                e.target.value = "";
              }}
            />
          </label>

          {progress && (
            <p className="text-ink-primary" aria-live="polite">
              {busy
                ? `Saving ${progress.done} of ${progress.total}…`
                : `Saved ${progress.total - progress.failed.length} photo${progress.total - progress.failed.length === 1 ? "" : "s"}.`}
              {progress.failed.length > 0 && (
                <span className="block text-xs text-red-300">
                  {progress.failed.join(" · ")}
                </span>
              )}
            </p>
          )}

          {files.length > 0 && !busy && (
            <div className="rounded-md border border-line bg-surface-2 p-3">
              <p className="text-ink-secondary">
                {files.length} files · {toSave.length} to save
                {withPhoto && !replace
                  ? ` · ${withPhoto} skipped (already have a photo)`
                  : ""}
                {unmatched.length ? ` · ${unmatched.length} not matched` : ""}
              </p>
              {withPhoto > 0 && (
                <label className="mt-1 flex items-center gap-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={replace}
                    onChange={(e) => setReplace(e.target.checked)}
                  />
                  Replace photos parts already have
                </label>
              )}
              <ul className="mt-2 max-h-60 overflow-auto text-xs">
                {matches.map((m, i) => (
                  <li
                    key={i}
                    className={`flex gap-2 py-0.5 ${m.part && !m.problem ? "text-ink-secondary" : "text-red-300"}`}
                  >
                    <span className="min-w-0 flex-1 truncate">{m.file}</span>
                    <span className="shrink-0">
                      {m.part && !m.problem
                        ? `→ ${m.part.brand} ${m.part.name} (by ${m.by})`
                        : m.problem}
                    </span>
                  </li>
                ))}
              </ul>
              {missing.length > 0 && (
                <p className="mt-2 text-xs text-ink-muted">
                  Still without a photo:{" "}
                  {missing.map((p) => `${p.brand} ${p.name}`).join(", ")}
                </p>
              )}
              <button
                className="mt-2 rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-on-accent disabled:opacity-40"
                disabled={!toSave.length}
                onClick={run}
              >
                Save {toSave.length} photo{toSave.length === 1 ? "" : "s"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
