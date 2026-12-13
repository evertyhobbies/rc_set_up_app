import Link from "next/link";
import { sql } from "drizzle-orm";
import { rows } from "@/lib/rows";
import { currentUser } from "@/lib/currentUser";
import { PageHeader } from "@/components/PageHeader";
import { PreviewToggle } from "@/components/PreviewToggle";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  manufacturer: string;
  name: string;
  car_class: string;
  scale: string | null;
  has_sheet: boolean;
  files: number;
  versions: number;
  slots: number;
  downloads_url: string | null;
};

/** Admin: the model database. One row per model/year. */
export default async function AdminPage() {
  const me = await currentUser();
  const models = await rows<Row>(sql`
    SELECT m.id, m.manufacturer, m.name, m.car_class, m.scale, m.downloads_url,
           EXISTS (SELECT 1 FROM setup_templates t WHERE t.car_model_id = m.id AND t.sheet_name IS NOT NULL AND t.owner_id IS NULL) AS has_sheet,
           (SELECT count(*)::int FROM model_files f WHERE f.car_model_id = m.id) AS files,
           (SELECT count(*)::int FROM setups s WHERE s.car_model_id = m.id AND s.user_id = ${me.id} AND s.version_no IS NOT NULL) AS versions,
           (SELECT count(*)::int FROM summary_slots ss JOIN setup_templates t ON t.id = ss.template_id WHERE t.car_model_id = m.id AND t.owner_id IS NULL) AS slots
      FROM car_models m
     WHERE ${me.role === "admin" ? sql`(m.owner_id IS NULL OR m.owner_id = ${me.id})` : sql`m.owner_id = ${me.id}`}
     ORDER BY m.manufacturer, m.model_name, m.year DESC NULLS LAST`);
  const [{ n: partsCount }] = await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM catalog_parts WHERE owner_id IS NULL OR owner_id = ${me.id}`);
  const [tx] = await rows<{ n: number; aliases: string | null }>(sql`
    SELECT count(*)::int AS n, string_agg(coalesce(class_label, number), ' · ' ORDER BY sort_order) AS aliases FROM transponders WHERE user_id = ${me.id}`);
  // A racer's chassis (from their garage) and whether they use the default layout or their own version
  const chassis =
    me.role === "admin"
      ? []
      : await rows<{ id: string; manufacturer: string; name: string; car_class: string; scale: string | null; cars: number; mine: boolean; has_sheet: boolean }>(sql`
          SELECT m.id, m.manufacturer, m.name, m.car_class, m.scale, count(g.id)::int AS cars,
                 EXISTS (SELECT 1 FROM setup_templates t WHERE t.car_model_id = m.id AND t.owner_id = ${me.id} AND t.personal AND t.retired_at IS NULL) AS mine,
                 EXISTS (SELECT 1 FROM setup_templates t WHERE t.car_model_id = m.id AND t.owner_id IS NULL AND (t.sheet_name IS NOT NULL OR t.custom)) AS has_sheet
            FROM garage_cars g JOIN car_models m ON m.id = g.chassis_model_id
           WHERE g.user_id = ${me.id} AND m.owner_id IS NULL
           GROUP BY m.id ORDER BY m.manufacturer, m.name`);
  // Racers' chassis and documents suggested for everyone, waiting for an admin
  const [{ n: waiting }] =
    me.role === "admin"
      ? await rows<{ n: number }>(sql`
          SELECT ((SELECT count(*) FROM model_files f JOIN car_models m ON m.id = f.car_model_id
                    WHERE f.status = 'pending' AND m.owner_id IS NULL)
                + (SELECT count(*) FROM car_models WHERE owner_id IS NOT NULL AND submitted_at IS NOT NULL))::int AS n`)
      : [{ n: 0 }];
  // Racers' parts suggested for everyone's list
  const [{ n: partRequests }] =
    me.role === "admin"
      ? await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM catalog_parts WHERE owner_id IS NOT NULL AND submitted_at IS NOT NULL`)
      : [{ n: 0 }];

  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader
        title="App setup"
        sub="Your transponders, the model database and who can sign in"
        right={
          me.role === "admin" ? (
            <PreviewToggle
              on
              className="rounded-md border border-line bg-surface-1 px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40"
            >
              Preview as a racer
            </PreviewToggle>
          ) : undefined
        }
      />
      {waiting > 0 && (
        <Link href="/admin/chassis-requests" className="mb-6 block rounded-md border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn hover:border-warn">
          {waiting} chassis or document{waiting === 1 ? "" : "s"} suggested for the shared catalog →
        </Link>
      )}
      {partRequests > 0 && (
        <Link href="/admin/part-requests" className="mb-6 block rounded-md border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn hover:border-warn">
          {partRequests} part{partRequests === 1 ? "" : "s"} suggested for everyone&apos;s list →
        </Link>
      )}

      <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-muted">My racing info</h2>
      <div className="mb-8 grid gap-2 sm:grid-cols-2">
        <Link
          href="/admin/transponders"
          className="rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40"
        >
          <div className="text-sm font-medium text-ink-primary">Transponders</div>
          <div className="truncate text-xs text-ink-secondary">
            {tx?.n ? `${tx.n} · ${tx.aliases}` : "Add your transponder numbers"}
          </div>
        </Link>
        <Link href="/admin/catalog" className="rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40">
          <div className="text-sm font-medium text-ink-primary">Car catalog</div>
          <div className="truncate text-xs text-ink-secondary">Scales, car types, manufacturers and models</div>
        </Link>
        <Link href="/admin/parts-catalog" className="rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40">
          <div className="text-sm font-medium text-ink-primary">Parts catalog</div>
          <div className="truncate text-xs text-ink-secondary">
            {partsCount ? `${partsCount} parts · everyone's plus your own, for setups and your garage` : "Shock oils, springs, tires, motors, ESCs, bodies… for setups and your garage"}
          </div>
        </Link>
        {me.role === "admin" && (
          <Link href="/admin/drawings" className="rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40">
            <div className="text-sm font-medium text-ink-primary">Summary drawings</div>
            <div className="truncate text-xs text-ink-secondary">The car drawings each chassis&apos;s Summary can use</div>
          </Link>
        )}
        {me.role === "admin" && (
          <Link href="/admin/racers" className="rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40">
            <div className="text-sm font-medium text-ink-primary">Racers & invites</div>
            <div className="truncate text-xs text-ink-secondary">Who can sign in to the beta</div>
          </Link>
        )}
      </div>

      {chassis.length > 0 && (
        <>
          <h2 className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-muted">My chassis</h2>
          <p className="mb-3 text-sm text-ink-secondary">
            The sheet and Summary layout your cars use. Start from the default, then customize it and save it as your own.
          </p>
          <div className="mb-8 flex flex-col gap-2">
            {chassis.map((c) => (
              <Link
                key={c.id}
                href={`/admin/models/${c.id}`}
                className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40"
              >
                <div>
                  <div className="text-sm font-medium text-ink-primary">{c.manufacturer} {c.name}</div>
                  <div className="text-xs text-ink-secondary">
                    {c.car_class}{c.scale ? ` · ${c.scale}` : ""} · {c.cars} car{c.cars === 1 ? "" : "s"}
                  </div>
                </div>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${c.mine ? "border-accent/40 text-accent" : c.has_sheet ? "border-line text-ink-muted" : "border-warn/40 text-warn"}`}
                >
                  {c.mine ? "my version" : c.has_sheet ? "default" : "no sheet"}
                </span>
              </Link>
            ))}
          </div>
        </>
      )}

      <h2 className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-muted">
        {me.role === "admin" ? "Model database (system)" : "My models"}
      </h2>
      <p className="mb-3 text-sm text-ink-secondary">Setup sheets, files and summary layouts per model/year</p>
      <Link
        href="/admin/catalog?tab=models"
        className="mb-4 flex items-center justify-center rounded-md border border-dashed border-accent/50 px-4 py-4 text-sm font-medium text-accent hover:bg-accent/5"
      >
        + Add model
      </Link>
      <div className="flex flex-col gap-2">
        {models.map((m) => (
          <Link
            key={m.id}
            href={`/admin/models/${m.id}`}
            className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40"
          >
            <div>
              <div className="text-sm font-medium text-ink-primary">{m.manufacturer} {m.name}</div>
              <div className="text-xs text-ink-secondary">{m.car_class}{m.scale ? ` · ${m.scale}` : ""}</div>
            </div>
            <div className="flex flex-wrap justify-end gap-1.5 font-mono text-[10px]">
              <span className={`rounded border px-1.5 py-0.5 ${m.has_sheet ? "border-accent/40 text-accent" : "border-line text-ink-muted"}`}>
                {m.has_sheet ? "sheet ✓" : "no sheet"}
              </span>
              <span className="rounded border border-line px-1.5 py-0.5 text-ink-muted">{m.files} files</span>
              {m.downloads_url && <span className="rounded border border-line px-1.5 py-0.5 text-ink-muted">link ✓</span>}
              <span className="rounded border border-line px-1.5 py-0.5 text-ink-muted">{m.slots} summary</span>
              <span className="rounded border border-line px-1.5 py-0.5 text-ink-muted">v{m.versions}</span>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
