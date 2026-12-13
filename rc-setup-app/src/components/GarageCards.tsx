"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { copyGarageCar, setGarageOrder } from "@/app/garage/actions";
import {
  GarageCarEditor,
  type ChassisChoice,
  type EditableCar,
} from "./GarageCarEditor";
import type { CatalogChoice } from "@/lib/catalogPicks";
import { GarageTxPicker, type GarageTx } from "./GarageTxPicker";
import type { Brand } from "./admin/TransponderAdmin";


/** Links that open a document or the maker's site: blue text, so they read as links beside the page buttons. */
const linkBtn =
  "rounded-md border border-line px-3 py-1.5 text-sm text-accent hover:border-accent/50 hover:underline";

/** Short names for the card's direct document links. */
const DOC_LABEL: Record<string, string> = {
  manual: "Manual",
  parts_list: "Parts list",
  exploded_view: "Exploded view",
  setup_sheet: "Setup sheet",
};
export type CardCar = EditableCar & {
  chassis: string;
  manufacturer: string;
  scale: string | null;
  motor: string | null;
  esc: string | null;
  latest: string | null;
  latestDate: string | null;
  files: number;
  docs: { id: string; kind: string }[]; // newest manual / parts list / exploded view / setup sheet, for direct links
  downloadsUrl: string | null;
  transponders: { number: string; alias: string | null }[];
};

/** The garage: one card per car, each editable in place, plus "+ Add car". */
export function GarageCards({
  cars,
  chassis,
  motors,
  escs,
  bodies,
  allTx = [],
  txBrands = [],
  startAdding,
}: {
  cars: CardCar[];
  chassis: ChassisChoice[];
  motors: CatalogChoice[];
  escs: CatalogChoice[];
  bodies: CatalogChoice[];
  allTx?: GarageTx[]; // every transponder of yours and the car it's in now
  txBrands?: Brand[]; // transponder manufacturers, for adding a new one from a card
  startAdding: boolean;
}) {
  const [adding, setAdding] = useState(startAdding || cars.length === 0);
  const [editing, setEditing] = useState<string | null>(null);

  // Card order: drag a card by its grip (mouse or touch) or move it with the arrow keys; saved on drop
  const ids = cars.map((c) => c.id).join(",");
  const [order, setOrder] = useState(() => cars.map((c) => c.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [copying, setCopying] = useState<string | null>(null);
  const router = useRouter();
  // Copy a car, then open the copy's editor so it can be renamed / given its class
  const copy = async (id: string) => {
    setCopying(id);
    setOrderError(null);
    const res = await copyGarageCar(id).catch(() => ({
      error: "The copy didn't save. Try again.",
      id: undefined,
    }));
    setCopying(null);
    if ("error" in res && res.error) return setOrderError(res.error);
    router.refresh();
    if (res.id) setEditing(res.id);
  };
  const before = useRef<string[]>([]);
  useEffect(() => {
    if (!dragging) setOrder(ids ? ids.split(",") : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  const byId = new Map(cars.map((c) => [c.id, c]));
  const shown = [
    ...order.map((id) => byId.get(id)).filter((c): c is CardCar => !!c),
    ...cars.filter((c) => !order.includes(c.id)),
  ];
  const save = async (next: string[]) => {
    if (next.join(",") === before.current.join(",")) return;
    setOrderError(null);
    const res = await setGarageOrder(next).catch(() => ({ ok: false }));
    if (!res.ok) {
      setOrder(before.current);
      setOrderError("The new order didn't save. Try again.");
    }
  };
  const startDrag = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    before.current = order;
    setDragging(id);
    let latest = order;
    const onMove = (ev: PointerEvent) => {
      const over = (
        document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null
      )?.closest<HTMLElement>("[data-car-card]")?.dataset.carCard;
      if (over && over !== id) {
        const from = latest.indexOf(id),
          to = latest.indexOf(over);
        if (from >= 0 && to >= 0) {
          latest = [...latest];
          latest.splice(from, 1);
          latest.splice(to, 0, id);
          setOrder(latest);
        }
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setDragging(null);
      save(latest);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };
  const nudge = (id: string, dir: -1 | 1) => {
    const i = order.indexOf(id),
      j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    before.current = order;
    const n = [...order];
    [n[i], n[j]] = [n[j], n[i]];
    setOrder(n);
    save(n);
  };

  const editorProps = { chassis, motors, escs, bodies };

  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-primary">
            Garage
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Your cars, each built on a chassis from the catalog, with their
            setups and chips.
          </p>
        </div>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="shrink-0 rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-on-accent hover:brightness-110"
          >
            + Add car
          </button>
        )}
      </div>

      {adding && (
        <section className="mb-6 rounded-xl border border-accent/40 bg-surface-1 p-5">
          <h2 className="mb-3 text-sm font-medium text-ink-primary">New car</h2>
          <GarageCarEditor
            car={null}
            {...editorProps}
            onClose={() => setAdding(false)}
          />
          <p className="mt-3 text-xs text-ink-muted">
            Several cars can use the same chassis, e.g. a 25.5 TC and a 25.5
            Porsche on the X4 &apos;26. Each keeps its own setups. Missing a
            chassis? Add it in{" "}
            <Link href="/admin/catalog?tab=models" className="text-accent">
              Car catalog
            </Link>
            .
          </p>
        </section>
      )}

      {orderError && (
        <p className="mb-3 text-sm text-red-300" role="alert">
          {orderError}
        </p>
      )}
      <div
        className={`grid gap-4 md:grid-cols-2 ${dragging ? "select-none" : ""}`}
      >
        {shown.map((c) => (
          <div
            key={c.id}
            data-car-card={c.id}
            className={`flex flex-col rounded-xl border bg-surface-1 p-5 transition-shadow ${
              dragging === c.id
                ? "border-accent/60 opacity-80 shadow-lg ring-2 ring-accent/40"
                : "border-line"
            }`}
          >
            {editing === c.id ? (
              <GarageCarEditor
                car={c}
                {...editorProps}
                onClose={() => setEditing(null)}
              />
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-ink-muted">
                      {[c.carClass, c.scale].filter(Boolean).join(" · ") || " "}
                    </div>
                    <h2 className="text-lg font-medium text-ink-primary">
                      {c.name}
                    </h2>
                    <div className="text-sm text-ink-secondary">
                      {c.chassis}
                      {c.body ? ` · ${c.body}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {shown.length > 1 && (
                      <button
                        type="button"
                        onPointerDown={(e) => startDrag(e, c.id)}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                            e.preventDefault();
                            nudge(c.id, -1);
                          } else if (
                            e.key === "ArrowDown" ||
                            e.key === "ArrowRight"
                          ) {
                            e.preventDefault();
                            nudge(c.id, 1);
                          }
                        }}
                        className={`touch-none rounded-md border border-line px-2 py-1 text-xs leading-none text-ink-muted hover:border-accent/40 hover:text-accent ${
                          dragging === c.id ? "cursor-grabbing" : "cursor-grab"
                        }`}
                        aria-label={`Move ${c.name}: drag, or use the arrow keys`}
                        title="Drag to reorder"
                      >
                        ⠿
                      </button>
                    )}
                    <button
                      onClick={() => copy(c.id)}
                      disabled={copying !== null}
                      className="rounded-md border border-line px-2.5 py-1 text-xs text-ink-secondary hover:border-accent/40 hover:text-accent disabled:opacity-50"
                      title="Make a new car from this one, with its current setup"
                    >
                      {copying === c.id ? "Copying…" : "Copy"}
                    </button>
                    <button
                      onClick={() => setEditing(c.id)}
                      className="rounded-md border border-line px-2.5 py-1 text-xs text-ink-secondary hover:border-accent/40 hover:text-accent"
                    >
                      Edit
                    </button>
                  </div>
                </div>

                <div
                  className={
                    c.photoV
                      ? "mt-1 grid grid-cols-[minmax(0,1fr)_34%] gap-4"
                      : ""
                  }
                >
                  <div className="min-w-0">
                    {(c.motor || c.esc) && (
                      <div className="mt-2 break-words text-xs text-ink-secondary">
                        {[
                          c.motor && `Motor: ${c.motor}`,
                          c.esc && `ESC: ${c.esc}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                    {c.notes && (
                      <p className="mt-2 whitespace-pre-line text-xs text-ink-secondary">
                        {c.notes}
                      </p>
                    )}

                    <GarageTxPicker carId={c.id} carName={c.name} carClass={c.carClass} all={allTx} brands={txBrands} />

                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-[10px] uppercase tracking-wide text-ink-muted">
                          Setup versions
                        </dt>
                        <dd className="text-ink-primary">{c.versions}</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] uppercase tracking-wide text-ink-muted">
                          Chassis files
                        </dt>
                        <dd className="text-ink-primary">{c.files}</dd>
                      </div>
                      {c.latest && (
                        <div className="col-span-2">
                          <dt className="text-[10px] uppercase tracking-wide text-ink-muted">
                            Latest version
                          </dt>
                          <dd className="truncate text-ink-secondary">
                            {c.latest}
                            {c.latestDate ? ` · ${c.latestDate}` : ""}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                  {c.photoV && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/garage/${c.id}/photo?v=${c.photoV}`}
                      alt={c.name}
                      className="mt-2 aspect-[4/5] w-full rounded-lg border border-line object-cover"
                      loading="lazy"
                    />
                  )}
                </div>

                <div className="mt-auto flex flex-wrap gap-2 pt-5">
                  <Link
                    href={`/garage/${c.id}`}
                    className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent hover:brightness-110"
                  >
                    Setups
                  </Link>
                  <Link
                    href={`/garage/${c.id}/summary`}
                    className="rounded-md border border-accent/50 px-3 py-1.5 text-sm font-medium text-accent hover:bg-accent/10"
                  >
                    Summary
                  </Link>
                  <Link
                    href={`/files#${c.chassisModelId}`}
                    className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40"
                  >
                    Manuals & parts
                  </Link>
                  {c.docs.map((d) => (
                    <a
                      key={d.id}
                      href={`/api/files/${d.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className={linkBtn}
                    >
                      {DOC_LABEL[d.kind] ?? d.kind} ↗
                    </a>
                  ))}
                  {c.downloadsUrl && (
                    <a
                      href={c.downloadsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={linkBtn}
                    >
                      {c.manufacturer} downloads ↗
                    </a>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
