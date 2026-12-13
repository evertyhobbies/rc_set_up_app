import Link from "next/link";
import { visibleFiles } from "@/lib/fileVisibility";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { carModels, modelFiles } from "@/db/schema";
import { getGarageCar } from "@/lib/garage";
import { isUuid } from "@/lib/rows";
import { layoutForChassis, templateForCar } from "@/lib/templates";
import { CarSheet, type SheetChoice } from "@/components/CarSheet";
import { rows } from "@/lib/rows";
import { ensureMaster, eventDefaults, listVersions } from "@/lib/modelSetups";
import { PageHeader, btnGhost, btnPrimary } from "@/components/PageHeader";
import { SaveVersionForm } from "@/components/SaveVersionForm";
import { ImportFilledSheet } from "@/components/ImportFilledSheet";
import { canEditModel, canSeeModel, currentUser } from "@/lib/currentUser";
import { FileManager } from "@/components/FileManager";
import { ModelDrawingPicker } from "@/components/ModelDrawingPicker";
import { getDrawing, listDrawings } from "@/lib/drawing";

export const dynamic = "force-dynamic";

/** A garage car: its master setup and saved versions, on its chassis's sheet. */
export default async function CarPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const car = await getGarageCar(id);
  if (!car) notFound();
  const [model] = await db
    .select()
    .from(carModels)
    .where(eq(carModels.id, car.chassisId));
  if (!model || !(await canSeeModel(model.id))) notFound();

  const canEdit = await canEditModel(model.id);
  const me = await currentUser();
  const template = await templateForCar(car);
  const master = await ensureMaster(car.id);
  const [versions, files, defaults, drawing] = await Promise.all([
    listVersions(car.id),
    db
      .select()
      .from(modelFiles)
      .where(
        and(
          eq(modelFiles.carModelId, model.id),
          // Everyone's files, your own, and (admins) ones suggested for everyone
          visibleFiles(me.id, me.role === "admin"),
        ),
      )
      .orderBy(desc(modelFiles.createdAt)),
    eventDefaults(template.id, master.id),
    getDrawing(model.id),
  ]);
  const base = `/garage/${car.id}/setups`;
  const chassisSheet = car.templateId ? await layoutForChassis(model.id, me.id) : template;
  const choices = await sheetChoices(me.id, model);
  const sheet = (
    <CarSheet
      garageCarId={car.id}
      masterId={master.id}
      choices={choices}
      current={template.sheetName}
      usingOwn={template.ownerId === me.id && !template.personal}
      myVersion={template.personal}
      picked={!!car.templateId}
      chassisHasSheet={!!chassisSheet.sheetName}
      defaultName={`${model.manufacturer} ${model.name} setup sheet`}
      chassisFiles={files
        .filter((f) => f.kind === "setup_sheet" && f.pathname)
        .map((f) => ({ id: f.id, title: f.title, filename: f.filename ?? "setup-sheet.pdf" }))}
      editsChassis={canEdit}
      sharedChassis={model.ownerId === null}
    />
  );

  const drawingLibrary = await listDrawings();
  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader
        back="/garage"
        eyebrow={[
          car.carClass,
          `${model.manufacturer} ${model.name}`,
          model.scale,
        ]
          .filter(Boolean)
          .join(" · ")}
        title={car.name}
        sub={car.body ?? undefined}
        right={
          <Link href={`/admin/models/${model.id}`} className={btnGhost}>
            {canEdit ? "Admin" : "Customize layout"}
          </Link>
        }
      />

      {!template.sheetName ? (
        <section className="mb-6 rounded-md border border-warn/40 bg-warn/5 p-4">
          <h2 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-warn">Setup sheet</h2>
          {sheet}
          {canEdit && model.ownerId === null && (
            <p className="mt-3 text-xs text-ink-muted">
              Admin: to set this chassis up for everyone,{" "}
              <Link href={`/admin/models/${model.id}`} className="text-accent">
                upload its sheet in Admin
              </Link>
              .
            </p>
          )}
        </section>
      ) : (
        <>
          <section className="mb-5 rounded-md border border-accent/40 bg-surface-1 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-accent">
                  Master
                </div>
                <div className="text-sm text-ink-secondary">
                  {template.custom
                    ? "The working setup: edit it on the Summary, then save versions."
                    : "The working setup: edit it on the sheet, then save versions."}
                </div>
              </div>
              <div className="flex gap-2">
                {template.custom ? (
                  <>
                    {(template.personal || (canEdit && !template.ownerId)) && (
                      <Link
                        href={`/admin/models/${model.id}/builder`}
                        className={btnGhost}
                      >
                        Edit layout
                      </Link>
                    )}
                    <Link
                      href={`${base}/${master.id}?view=summary`}
                      className={btnPrimary}
                    >
                      Edit master
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href={`${base}/${master.id}?view=summary`}
                      className={btnGhost}
                    >
                      Summary
                    </Link>
                    <Link
                      href={`${base}/${master.id}?view=sheet`}
                      className={btnPrimary}
                    >
                      Edit on sheet
                    </Link>
                  </>
                )}
              </div>
            </div>
            <div className="mt-3">{sheet}</div>
            <div className="mt-4 border-t border-line pt-4">
              <SaveVersionForm
                garageCarId={car.id}
                nextVersion={(versions[0]?.versionNo ?? 0) + 1}
                defaults={defaults}
                versionsBase={base}
              />
            </div>
          </section>

          {canEdit && (
            <section className="mb-5 rounded-md border border-line bg-surface-1 p-4">
              <h2 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Summary drawing
              </h2>
              <ModelDrawingPicker carModelId={model.id} current={drawing} library={drawingLibrary} admin={me.role === "admin"} />
            </section>
          )}

          <section className="mb-8">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Versions
              </h2>
            </div>
            <div className={template.custom ? "hidden" : "mb-3"}>
              <ImportFilledSheet
                garageCarId={car.id}
                templateId={template.id}
                nextVersion={(versions[0]?.versionNo ?? 0) + 1}
              />
            </div>
            {versions.length === 0 && (
              <p className="text-sm text-ink-muted">
                No versions yet. Save the master as v1 when it&apos;s ready.
              </p>
            )}
            <div className="flex flex-col gap-2">
              {versions.map((v) => (
                <Link
                  key={v.id}
                  href={`${base}/${v.id}?view=summary`}
                  className="flex items-center gap-3 rounded-md border border-line bg-surface-1 px-4 py-3 transition-colors hover:border-accent/40"
                >
                  <span className="w-10 shrink-0 font-mono text-sm text-accent">
                    v{v.versionNo}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink-primary">
                      {v.name}
                    </div>
                    <div className="text-xs text-ink-secondary">
                      {[v.track, v.eventDate?.toISOString().slice(0, 10)]
                        .filter(Boolean)
                        .join(" · ") ||
                        `Saved ${v.createdAt.toISOString().slice(0, 10)}`}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-ink-muted">→</span>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}

      <section id="files" className="scroll-mt-20">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Files
          </h2>
          {model.downloadsUrl && (
            <a
              href={model.downloadsUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-medium text-accent"
            >
              {model.manufacturer} downloads ↗
            </a>
          )}
        </div>
        <FileManager
          carModelId={model.id}
          readOnly={!canEdit && model.ownerId !== null}
          mode={canEdit ? "manage" : "submit"}
          files={files.map((f) => ({
            id: f.id,
            kind: f.kind,
            title: f.title,
            filename: f.filename,
            size: f.size,
            url: f.url,
            hasFile: !!f.pathname,
            status: f.status,
            mine: f.submittedBy === me.id,
            note: f.reviewNote,
            createdAt: f.createdAt.toISOString(),
          }))}
        />
      </section>
    </main>
  );
}

/**
 * Sheets a racer can use for a car: every shared chassis's imported PDF sheet (this car's family first),
 * plus their own uploads.
 */
async function sheetChoices(userId: string, model: { id: string; manufacturer: string; modelName: string | null }): Promise<SheetChoice[]> {
  const list = await rows<{ id: string; sheet_name: string; manufacturer: string; name: string; model_name: string | null; own: boolean }>(sql`
    SELECT * FROM (
      SELECT DISTINCT ON (t.car_model_id) t.id, t.sheet_name, m.manufacturer, m.name, m.model_name, false AS own
        FROM setup_templates t JOIN car_models m ON m.id = t.car_model_id
       WHERE t.owner_id IS NULL AND m.owner_id IS NULL AND t.sheet_name IS NOT NULL AND NOT t.custom
         AND EXISTS (SELECT 1 FROM sheet_widgets w WHERE w.template_id = t.id)
       ORDER BY t.car_model_id, t.version DESC) shared
    UNION ALL
    SELECT t.id, t.sheet_name, m.manufacturer, m.name, m.model_name, true
      FROM setup_templates t JOIN car_models m ON m.id = t.car_model_id
     WHERE t.owner_id = ${userId} AND t.sheet_name IS NOT NULL AND NOT t.personal AND t.retired_at IS NULL`);
  const family = (r: (typeof list)[number]) =>
    r.manufacturer === model.manufacturer && !!model.modelName && r.model_name === model.modelName;
  const group = (r: (typeof list)[number]) =>
    r.own ? "My sheets" : family(r) ? `${model.manufacturer} ${model.modelName}` : r.manufacturer === model.manufacturer ? model.manufacturer : "Other chassis";
  const rank = (r: (typeof list)[number]) => (r.own ? 0 : family(r) ? 1 : r.manufacturer === model.manufacturer ? 2 : 3);
  return list
    .sort((a, b) => rank(a) - rank(b) || `${a.manufacturer} ${a.name}`.localeCompare(`${b.manufacturer} ${b.name}`))
    .map((r) => ({ id: r.id, label: r.own ? r.sheet_name : `${r.manufacturer} ${r.name} · ${r.sheet_name}`, group: group(r) }));
}
