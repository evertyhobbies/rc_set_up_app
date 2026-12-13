import Link from "next/link";
import { sql } from "drizzle-orm";
import { rows } from "@/lib/rows";
import { visibleFiles } from "@/lib/fileVisibility";
import { PageHeader } from "@/components/PageHeader";
import { currentUser } from "@/lib/currentUser";
import { FileManager } from "@/components/FileManager";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  kind: string;
  title: string;
  filename: string | null;
  size: number | null;
  url: string | null;
  has_file: boolean;
  status: string;
  mine: boolean;
  review_note: string | null;
  created_at: Date;
  model_id: string;
};
type ModelRow = {
  id: string;
  model: string;
  manufacturer: string;
  downloads_url: string | null;
  owner_id: string | null;
  in_garage: boolean;
};

/**
 * Every model/year's reference files: manuals, parts lists, exploded views, setup sheets.
 * Every chassis in your garage shows (even empty). On shared chassis any racer can add files and links: they're
 * theirs only until they suggest one for everyone and an admin approves it.
 */
export default async function FilesPage() {
  const me = await currentUser();
  const userId = me.id;
  const admin = me.role === "admin";
  // Approved files, plus pending ones you added (admins see every pending one)
  const files = await rows<Row>(sql`
    SELECT f.id, f.kind, f.title, f.filename, f.size, f.url, f.pathname IS NOT NULL AS has_file, f.status, f.review_note,
           (f.submitted_by = ${userId}) AS mine, f.created_at, f.car_model_id AS model_id
      FROM model_files f JOIN car_models m ON m.id = f.car_model_id
     WHERE (m.owner_id IS NULL OR m.owner_id = ${userId})
       AND ${visibleFiles(userId, admin, "f")}
     ORDER BY f.status DESC, f.kind, f.title`);
  const withFiles = [...new Set(files.map((f) => f.model_id))];
  const models = await rows<ModelRow>(sql`
    SELECT m.id, m.manufacturer || ' ' || m.name AS model, m.manufacturer, m.downloads_url, m.owner_id,
           EXISTS (SELECT 1 FROM garage_cars g WHERE g.chassis_model_id = m.id AND g.user_id = ${userId}) AS in_garage
      FROM car_models m
     WHERE (m.owner_id IS NULL OR m.owner_id = ${userId})
       AND (m.downloads_url IS NOT NULL
            ${withFiles.length ? sql`OR m.id IN (${sql.join(withFiles.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}
            OR EXISTS (SELECT 1 FROM garage_cars g WHERE g.chassis_model_id = m.id AND g.user_id = ${userId}))
     ORDER BY in_garage DESC, m.manufacturer, m.model_name, m.year DESC NULLS LAST`);
  const byModel = new Map<string, Row[]>(models.map((m) => [m.id, []]));
  for (const f of files) byModel.get(f.model_id)?.push(f);
  const waiting = admin ? files.filter((f) => f.status === "pending").length : 0;

  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader title="Files" sub="Manuals, parts lists, exploded views and setup sheets" back="/" />
      {waiting > 0 && (
        <p className="mb-4 rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
          {waiting} file{waiting === 1 ? "" : "s"} suggested for everyone, waiting for your review. Approve or decline them below,
          or on <Link href="/admin/chassis-requests" className="underline">Chassis &amp; document requests</Link>.
        </p>
      )}
      {models.length === 0 && (
        <p className="text-sm text-ink-muted">
          Nothing yet. Add a car in your <Link href="/garage" className="text-accent">Garage</Link> to add its files here.
        </p>
      )}
      <div className="space-y-6">
        {models.map((m) => {
          const list = byModel.get(m.id) ?? [];
          const canEdit = m.owner_id === userId || (m.owner_id === null && admin);
          const mode = canEdit ? "manage" : "submit";
          const canAdd = canEdit || (m.owner_id === null && m.in_garage); // racers add to chassis they run
          const sheet = list.find((f) => f.kind === "setup_sheet" && f.has_file);
          return (
            <section key={m.id} id={m.id} className="scroll-mt-20">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="text-sm font-medium text-ink-primary">
                  {m.model}
                  {m.in_garage && <span className="ml-2 text-[11px] font-normal text-ink-muted">in your garage</span>}
                </h2>
                <div className="flex gap-3">
                  {m.downloads_url && (
                    <a href={m.downloads_url} target="_blank" rel="noreferrer" className="text-xs font-medium text-accent">
                      {m.manufacturer} downloads ↗
                    </a>
                  )}
                  {canEdit && (
                    <Link href={`/admin/models/${m.id}`} className="text-xs text-ink-muted hover:text-accent">
                      Manage
                    </Link>
                  )}
                </div>
              </div>
              {canEdit && sheet && (
                <p className="mb-2 text-xs text-ink-secondary">
                  A setup sheet PDF is here.{" "}
                  <Link href={`/admin/models/${m.id}?sheet=replace`} className="text-accent">
                    Make it this chassis&apos;s setup sheet
                  </Link>{" "}
                  (download it, then upload it there).
                </p>
              )}
              <FileManager
                carModelId={m.id}
                readOnly={!canAdd}
                mode={mode}
                files={list.map((f) => ({
                  id: f.id,
                  kind: f.kind,
                  title: f.title,
                  filename: f.filename,
                  size: f.size,
                  url: f.url,
                  hasFile: f.has_file,
                  status: f.status,
                  mine: f.mine,
                  note: f.review_note,
                  createdAt: new Date(f.created_at).toISOString(),
                }))}
              />
            </section>
          );
        })}
      </div>
    </main>
  );
}
