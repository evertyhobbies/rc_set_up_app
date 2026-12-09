"use client";

import Link from "next/link";
import { useState } from "react";
import {
  GarageCarEditor,
  type ChassisChoice,
  type EditableCar,
  type PartChoice,
} from "./GarageCarEditor";
import type { PickOption } from "@/lib/catalogPicks";

export type CardCar = EditableCar & {
  chassis: string;
  manufacturer: string;
  scale: string | null;
  motor: string | null;
  esc: string | null;
  latest: string | null;
  latestDate: string | null;
  files: number;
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
  startAdding,
}: {
  cars: CardCar[];
  chassis: ChassisChoice[];
  motors: PartChoice[];
  escs: PartChoice[];
  bodies: PickOption[];
  startAdding: boolean;
}) {
  const [adding, setAdding] = useState(startAdding || cars.length === 0);
  const [editing, setEditing] = useState<string | null>(null);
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

      <div className="grid gap-4 md:grid-cols-2">
        {cars.map((c) => (
          <div
            key={c.id}
            className="flex flex-col rounded-xl border border-line bg-surface-1 p-5"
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
                  <button
                    onClick={() => setEditing(c.id)}
                    className="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs text-ink-secondary hover:border-accent/40 hover:text-accent"
                  >
                    Edit
                  </button>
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

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {c.transponders.map((t) => (
                        <span
                          key={t.number}
                          className="rounded-md border border-line bg-surface-2 px-2 py-0.5 text-xs text-ink-secondary"
                        >
                          <span className="font-mono text-ink-primary">
                            {t.number}
                          </span>
                          {t.alias ? ` · ${t.alias}` : ""}
                        </span>
                      ))}
                      {!c.transponders.length && (
                        <span className="text-xs text-ink-muted">
                          No transponder in it now
                        </span>
                      )}
                    </div>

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
                  {c.downloadsUrl && (
                    <a
                      href={c.downloadsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40"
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
