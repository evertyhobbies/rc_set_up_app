import Link from "next/link";
import { summaryDonor } from "@/lib/summaryFamily";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { visibleFiles } from "@/lib/fileVisibility";
import { db } from "@/db";
import { carModels, modelFiles, summarySlots } from "@/db/schema";
import { rows, isUuid } from "@/lib/rows";
import { templateForModel } from "@/lib/templates";
import { ensureMaster } from "@/lib/modelSetups";
import { firstCarOn } from "@/lib/garage";
import { parseGearing } from "@/lib/gearing";
import { GearingSettings } from "@/components/GearingSettings";
import { SummaryBlockSettings } from "@/components/SummaryBlockSettings";
import { BLOCK_KEYS, parseBlocks, parseBlocksOff } from "@/lib/summaryBlocks";
import { suggestSlots, type Slot, type Zone } from "@/lib/summarySlots";
import { PageHeader, btnGhost, btnPrimary } from "@/components/PageHeader";
import { SheetImporter } from "@/components/SheetImporter";
import { SlotEditor } from "@/components/SlotEditor";
import { FileManager } from "@/components/FileManager";
import { canEditModel, canSeeModel, currentUser } from "@/lib/currentUser";
import { layoutHash, personalTemplate } from "@/lib/layouts";
import { LayoutActions } from "@/components/LayoutActions";
import { DownloadsLinkEditor } from "@/components/DownloadsLink";
import { ModelDrawingPicker } from "@/components/ModelDrawingPicker";
import { CustomSheetChoice } from "@/components/CustomSheetChoice";
import { getDrawing, listDrawings } from "@/lib/drawing";

export const dynamic = "force-dynamic";

/** Admin page for one model/year: its setup sheet (the template), files and summary layout. */
export default async function AdminModelPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sheet?: string }>;
}) {
  const { id } = await params;
  const { sheet } = await searchParams;
  if (!isUuid(id)) notFound();
  const [model] = await db.select().from(carModels).where(eq(carModels.id, id));
  if (!model) notFound();
  // Admins (and a private model's owner) edit the default layout. Other racers see it, and can make their own version.
  const editsDefault = await canEditModel(model.id);
  if (!editsDefault && !(await canSeeModel(model.id))) notFound();
  const me = await currentUser();
  const def = await templateForModel(model.id);
  const mine = editsDefault ? null : await personalTemplate(me.id, model.id);
  const template = mine ?? def;
  // No Summary layout of its own: the family's newest one is used (lib/summaryFamily)
  const borrowed = (await summaryDonor(template))?.label ?? null;
  const canLayout = editsDefault || !!mine;
  // Has the default changed since the racer copied it?
  const defaultChanged = !!mine && mine.basedOnHash !== null && (mine.basedOn !== def.id || (await layoutHash(def.id)) !== mine.basedOnHash);
  const defHasSheet = !!def.sheetName || def.custom;
  // Your master setup on this chassis, through your first garage car built on it (if any)
  const carId = await firstCarOn(model.id);
  const master = carId ? await ensureMaster(carId) : null;
  const path = `/admin/models/${id}`;

  const [boxes, slots, files, drawing] = await Promise.all([
    rows<{ pdf_field: string; label: string | null; kind: string }>(sql`
      SELECT DISTINCT ON (pdf_field) pdf_field, label, kind FROM sheet_widgets
       WHERE template_id = ${template.id} ORDER BY pdf_field, page_index, y, x`),
    db.select().from(summarySlots).where(eq(summarySlots.templateId, template.id)).orderBy(summarySlots.sortOrder),
    db
      .select()
      .from(modelFiles)
      .where(and(eq(modelFiles.carModelId, model.id), visibleFiles(me.id, me.role === "admin")))
      .orderBy(desc(modelFiles.createdAt)),
    getDrawing(model.id),
  ]);
  const hasSheet = !!template.sheetName && boxes.length > 0;
  // Which sheet box holds each field (for the summary blocks' "box on the sheet" pickers)
  const fieldBoxes = new Map(
    (await rows<{ field_id: string; pdf_field: string }>(sql`
      SELECT DISTINCT ON (field_id) field_id, pdf_field FROM sheet_widgets WHERE template_id = ${template.id} AND field_id IS NOT NULL`)).map((r) => [r.field_id, r.pdf_field]),
  );
  const current: Slot[] = slots.map((s) => ({ zone: s.zone as Zone, pdfField: s.pdfField, label: s.label, unit: s.unit }));

  const drawingLibrary = await listDrawings();
  return (
    <main className="mx-auto min-h-screen max-w-4xl bg-surface-0 px-5 py-8">
      <PageHeader
        back="/admin"
        eyebrow={`${model.carClass}${model.scale ? ` · ${model.scale}` : ""}`}
        title={`${model.manufacturer} ${model.name}`}
        right={
          <Link href={carId ? `/garage/${carId}` : "/garage?add=1"} className={btnPrimary}>
            {carId ? "Open my car's setups" : "Add a car on this chassis"}
          </Link>
        }
      />

      {!editsDefault && (
        <section className={`mb-6 rounded-md border p-4 ${mine ? "border-accent/40 bg-accent/5" : "border-line bg-surface-1"}`}>
          <LayoutActions carModelId={model.id} mine={!!mine} defaultChanged={defaultChanged} defHasSheet={defHasSheet} />
        </section>
      )}

      {/* 1. Setup sheet = the template */}
      <section className="mb-6 rounded-md border border-line bg-surface-1 p-4">
        <h2 className="text-sm font-medium text-ink-primary">1 · Setup sheet</h2>
        {template.custom ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm text-ink-primary">Custom setup sheet</div>
              <div className="font-mono text-[11px] text-ink-muted">Built in the app around the drawing · edited on the Summary</div>
            </div>
            {canLayout && <Link href={`${path}/builder`} className={btnPrimary}>Edit sheet layout</Link>}
          </div>
        ) : hasSheet && sheet !== "replace" ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm text-ink-primary">{template.sheetName}</div>
              <div className="font-mono text-[11px] text-ink-muted">
                {template.sheetFilename} · {boxes.length} fillable boxes · the master is edited on this sheet
              </div>
            </div>
            {canLayout && (
              <div className="flex flex-wrap gap-2">
                <Link href={`${path}?sheet=replace`} className={btnGhost}>Replace with newer PDF</Link>
                <CustomSheetChoice carModelId={model.id} replacing />
              </div>
            )}
          </div>
        ) : !canLayout ? (
          <p className="mt-1 text-sm text-ink-muted">No setup sheet has been set up for this chassis yet.</p>
        ) : (
          <>
            <p className="mb-4 mt-1 text-sm text-ink-secondary">
              Upload the manufacturer&apos;s <b>editable</b> PDF setup sheet. It becomes the template for this model/year, and the master
              setup is edited directly on it.{hasSheet && " Replacing keeps every value already entered."}
            </p>
            {!hasSheet && (
              <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-accent/30 bg-accent/5 p-3">
                <p className="flex-1 text-sm text-ink-secondary">
                  No PDF, or don&apos;t like it? Build your own sheet in the app around the car&apos;s drawing.
                </p>
                <CustomSheetChoice carModelId={model.id} />
              </div>
            )}
            <SheetImporter
              templateId={template.id}
              defaultName={`${model.manufacturer} ${model.name} setup sheet`}
              setups={master ? [{ id: master.id, name: "Master" }] : []}
              doneHref={path}
            />
            {hasSheet && <Link href={path} className={`${btnGhost} mt-3 inline-block`}>Cancel</Link>}
          </>
        )}
      </section>

      {/* 2. Summary layout */}
      {canLayout && (
      <section className="mb-6 rounded-md border border-line bg-surface-1 p-4">
        <h2 className="text-sm font-medium text-ink-primary">2 · Summary layout</h2>
        <p className="mb-3 mt-1 text-sm text-ink-secondary">
          Choose which sheet boxes show on the Summary drawing, and where. Values are read-only there and always match the sheet.
        </p>
        {borrowed && (
          <p className="mb-3 rounded-md border border-accent/30 bg-accent/5 px-3 py-2 text-xs text-ink-secondary">
            No Summary layout of its own yet, so cars on it use <span className="text-ink-primary">{borrowed}</span>&apos;s
            (matched to this sheet by box name). Set up boxes here to give it its own.
          </p>
        )}
        {editsDefault && (
          <div className="mb-4 rounded-md border border-line bg-surface-0/40 p-3">
            <div className="mb-2 text-xs font-medium text-ink-secondary">Drawing</div>
            <ModelDrawingPicker carModelId={model.id} current={drawing} library={drawingLibrary} admin={me.role === "admin"} />
          </div>
        )}
        <div className="mb-4">
          <GearingSettings
            templateId={template.id}
            path={path}
            boxes={template.custom ? [] : boxes.map((b) => ({ name: b.pdf_field, label: b.label }))}
            initial={await gearingInitial(template.id, template.gearing)}
          />
          {BLOCK_KEYS.map((k) => (
            <div key={k} className="mt-3">
              <SummaryBlockSettings
                templateId={template.id}
                path={path}
                block={k}
                boxes={template.custom ? [] : boxes.map((b) => ({ name: b.pdf_field, label: b.label }))}
                initial={blockInitial(parseBlocks(template.blocks)[k], fieldBoxes, parseBlocksOff(template.blocks)[k])}
              />
            </div>
          ))}
        </div>
        {template.custom ? (
          <p className="text-sm text-ink-muted">
            The custom sheet <i>is</i> the summary layout. <Link href={`${path}/builder`} className="text-accent">Edit it here</Link>.
          </p>
        ) : hasSheet ? (
          <SlotEditor
            templateId={template.id}
            path={path}
            boxes={boxes.map((b) => ({ name: b.pdf_field, label: b.label }))}
            initial={current}
            suggested={suggestSlots(boxes.map((b) => b.pdf_field))}
          />
        ) : (
          <p className="text-sm text-ink-muted">Upload the setup sheet first.</p>
        )}
      </section>
      )}

      {editsDefault && (<>
      {/* 3. Manufacturer download page */}
      <section className="mb-6 rounded-md border border-line bg-surface-1 p-4">
        <h2 className="text-sm font-medium text-ink-primary">3 · Manufacturer download page</h2>
        <p className="mb-3 mt-1 text-sm text-ink-secondary">
          Link to {model.manufacturer}&apos;s download section for this car: newest setup sheets, manuals and parts lists.
        </p>
        <DownloadsLinkEditor carModelId={model.id} initial={model.downloadsUrl} path={path} />
      </section>

      {/* 4. Files */}
      <section className="mb-6 rounded-md border border-line bg-surface-1 p-4">
        <h2 className="text-sm font-medium text-ink-primary">4 · Files</h2>
        <p className="mb-3 mt-1 text-sm text-ink-secondary">Manual, parts list, exploded view and anything else for this model/year.</p>
        <FileManager
          carModelId={model.id}
          files={files.map((f) => ({ id: f.id, kind: f.kind, title: f.title, filename: f.filename, size: f.size, url: f.url, hasFile: !!f.pathname, status: f.status, mine: f.submittedBy === me.id, note: f.reviewNote, createdAt: f.createdAt.toISOString() }))}
        />
      </section>
      </>)}
    </main>
  );
}

/** The gearing form's starting values: the picked boxes by name (a field the sheet doesn't hold is "none"). */
async function gearingInitial(templateId: string, raw: unknown) {
  const g = parseGearing(raw);
  if (!g) return { show: false, pinionBox: "", spurBox: "", internalBox: "", internalDefault: "" };
  const ws = await rows<{ pdf_field: string; field_id: string }>(sql`
    SELECT DISTINCT ON (field_id) pdf_field, field_id FROM sheet_widgets
     WHERE template_id = ${templateId} AND field_id IN (${g.pinion}, ${g.spur}, ${g.internal})`);
  const box = (id: string) => ws.find((w) => w.field_id === id)?.pdf_field ?? "";
  return { show: true, pinionBox: box(g.pinion), spurBox: box(g.spur), internalBox: box(g.internal), internalDefault: g.internalDefault ? String(g.internalDefault) : "" };
}

/** A summary block's starting form: shown or not, and the sheet box (if any) behind each value. */
function blockInitial(ids: Record<string, string> | undefined, fieldBoxes: Map<string, string>, off: string[] = []) {
  if (!ids) return { show: false, boxes: {}, off: [] };
  return { show: true, boxes: Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, fieldBoxes.get(id) ?? ""])), off };
}
