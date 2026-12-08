import Link from "next/link";
import { sql } from "drizzle-orm";
import { currentUser } from "@/lib/currentUser";
import { canEditRow, listCatalog } from "@/lib/catalog";
import { GarageCard } from "@/components/GarageCard";
import { rows } from "@/lib/rows";

export const dynamic = "force-dynamic";

type Car = {
  id: string;
  name: string;
  manufacturer: string;
  car_class: string | null;
  scale: string | null;
  downloads_url: string | null;
  versions: number;
  latest: string | null;
  latest_date: string | null;
  files: number;
  transponders: { number: string; alias: string | null }[] | null;
  model: string;
  year: number | null;
  owner_id: string | null;
  nickname: string | null;
  notes: string | null;
};

/** Your cars: the models you run (a master setup or a transponder linked), with their chips, setups and files. */
export default async function GaragePage() {
  const me = await currentUser();
  const userId = me.id;
  const [types, scales] = await Promise.all([listCatalog("types", me), listCatalog("scales", me)]);
  const cars = await rows<Car>(sql`
    SELECT m.id, m.manufacturer || ' ' || m.name AS name, m.manufacturer, m.car_class, m.scale, m.downloads_url,
           coalesce(m.model_name, m.name) AS model, m.year, m.owner_id, n.nickname, n.notes,
           (SELECT count(*)::int FROM setups s WHERE s.car_model_id = m.id AND s.user_id = ${userId} AND s.version_no IS NOT NULL) AS versions,
           (SELECT 'v' || s.version_no || ' · ' || s.name FROM setups s
             WHERE s.car_model_id = m.id AND s.user_id = ${userId} AND s.version_no IS NOT NULL ORDER BY s.version_no DESC LIMIT 1) AS latest,
           (SELECT to_char(s.event_date, 'Mon DD, YYYY') FROM setups s
             WHERE s.car_model_id = m.id AND s.user_id = ${userId} AND s.version_no IS NOT NULL ORDER BY s.version_no DESC LIMIT 1) AS latest_date,
           (SELECT count(*)::int FROM model_files f WHERE f.car_model_id = m.id) AS files,
           (SELECT json_agg(json_build_object('number', t.number, 'alias', t.class_label) ORDER BY t.sort_order)
              FROM transponders t WHERE t.car_model_id = m.id AND t.user_id = ${userId}) AS transponders
      FROM car_models m
      LEFT JOIN car_nicknames n ON n.car_model_id = m.id AND n.user_id = ${userId}
     WHERE (m.owner_id IS NULL OR m.owner_id = ${userId})
       AND (EXISTS (SELECT 1 FROM setups s WHERE s.car_model_id = m.id AND s.user_id = ${userId})
            OR EXISTS (SELECT 1 FROM transponders t WHERE t.car_model_id = m.id AND t.user_id = ${userId}))
     ORDER BY m.manufacturer, m.model_name, m.year DESC NULLS LAST`);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8">
      <div className="mb-6 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-primary">Garage</h1>
          <p className="mt-1 text-sm text-ink-secondary">Your cars, the chips in them, their setups and manuals.</p>
        </div>
        <Link href="/models/new" className="shrink-0 rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-on-accent hover:brightness-110">
          + Add car
        </Link>
      </div>

      {cars.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-secondary">
          No cars yet. <Link href="/models/new" className="text-accent">Add your first car</Link>, or link a transponder to a car in{" "}
          <Link href="/settings" className="text-accent">Settings</Link>.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cars.map((c) => (
            <GarageCard
              key={c.id}
              sub={[c.car_class, c.scale].filter(Boolean).join(" · ")}
              title={
                <>
                  <h2 className="text-lg font-medium text-ink-primary">{c.nickname || c.name}</h2>
                  {c.nickname && <div className="text-xs text-ink-secondary">{c.name}</div>}
                </>
              }
              editor={{
                model: { id: c.id, manufacturer: c.manufacturer, model: c.model, year: c.year, type: c.car_class, scale: c.scale, downloadsUrl: c.downloads_url },
                nickname: c.nickname ?? "",
                notes: c.notes ?? "",
                canEditModel: canEditRow(me, c.owner_id),
                types: types.map((t) => t.name),
                scales: scales.map((t) => t.name),
              }}
            >
              {c.notes && <p className="mt-2 whitespace-pre-line text-xs text-ink-secondary">{c.notes}</p>}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {(c.transponders ?? []).map((t) => (
                  <span key={t.number} className="rounded-md border border-line bg-surface-2 px-2 py-0.5 text-xs text-ink-secondary">
                    <span className="font-mono text-ink-primary">{t.number}</span>
                    {t.alias ? ` · ${t.alias}` : ""}
                  </span>
                ))}
                {!c.transponders?.length && <span className="text-xs text-ink-muted">No transponder linked</span>}
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Setup versions</dt>
                  <dd className="text-ink-primary">{c.versions}</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Files</dt>
                  <dd className="text-ink-primary">{c.files}</dd>
                </div>
                {c.latest && (
                  <div className="col-span-2">
                    <dt className="text-[10px] uppercase tracking-wide text-ink-muted">Latest version</dt>
                    <dd className="truncate text-ink-secondary">
                      {c.latest}
                      {c.latest_date ? ` · ${c.latest_date}` : ""}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="mt-auto flex flex-wrap gap-2 pt-5">
                <Link href={`/models/${c.id}`} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent hover:brightness-110">
                  Setups
                </Link>
                <Link href={`/files#${c.id}`} className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40">
                  Manuals & parts
                </Link>
                {c.downloads_url && (
                  <a href={c.downloads_url} target="_blank" rel="noreferrer" className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40">
                    {c.manufacturer} downloads ↗
                  </a>
                )}
              </div>
            </GarageCard>
          ))}
        </div>
      )}
    </main>
  );
}
