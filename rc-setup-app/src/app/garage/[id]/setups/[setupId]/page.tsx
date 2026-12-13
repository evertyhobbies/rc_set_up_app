import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  carModels,
  setups,
  sheetPages,
  sheetWidgets,
  setupValues,
} from "@/db/schema";
import { isUuid, rows } from "@/lib/rows";
import { currentUserId } from "@/lib/currentUser";
import { templateForCar } from "@/lib/templates";
import { getSetupData } from "@/lib/getSetupData";
import { summaryItems } from "@/lib/summaryData";
import { valueKey, type SheetValues } from "@/lib/sheetValues";
import { PageHeader } from "@/components/PageHeader";
import { SheetView, type SheetWidget } from "@/components/SheetView";
import { SummaryView, type SummaryItem } from "@/components/SummaryView";
import { SummaryChooser, type ChooserGroup } from "@/components/SummaryChooser";
import { summaryDonor, familyKey } from "@/lib/summaryFamily";
import { boxKeyOf, fieldKeyOf, hideExtras, valueKeyOf } from "@/lib/summaryPrefs";
import { ZONE_LABEL } from "@/lib/summarySlots";
import { getDrawing } from "@/lib/drawing";
import { AllFields } from "@/components/AllFields";
import { VersionActions } from "@/components/VersionActions";
import { CustomSheet } from "@/components/CustomSheet";
import { CompareBar } from "@/components/CompareBar";
import { SaveVersionForm } from "@/components/SaveVersionForm";
import { loadCustomAreas, setupValueMap } from "@/lib/customSheet";
import { listVersions } from "@/lib/modelSetups";
import { getGarageCar } from "@/lib/garage";
import { loadExtras } from "@/lib/summaryExtras";
import { BLOCK_KEYS, BLOCKS, hasExtras, type SummaryExtras } from "@/lib/summaryBlocks";
import { SummaryExtrasView, WithExtras } from "@/components/SummaryBlocks";
import { PickLists } from "@/components/PickLists";

export const dynamic = "force-dynamic";

type View = "summary" | "sheet" | "fields";

/** Master or a saved version of a model/year: Summary (drawing) · Sheet (the PDF) · All fields. */
export default async function ModelSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; setupId: string }>;
  searchParams: Promise<{ view?: string; tier?: string; compare?: string }>;
}) {
  const { id, setupId } = await params;
  const sp = await searchParams;
  if (!isUuid(id) || !isUuid(setupId)) notFound();
  const car = await getGarageCar(id);
  if (!car) notFound();
  const [model] = await db
    .select()
    .from(carModels)
    .where(eq(carModels.id, car.chassisId));
  const userId = await currentUserId();
  const [setup] = await db
    .select()
    .from(setups)
    .where(
      and(
        eq(setups.id, setupId),
        eq(setups.garageCarId, car.id),
        eq(setups.userId, userId),
      ),
    );
  if (!model || !setup) notFound();
  const chassisId = model.id;

  const template = await templateForCar(car);
  const allExtras = await loadExtras(template, userId, car.id);
  // The racer's Summary choices, shared by every year of this model (e.g. all X4s)
  const family = familyKey(model.manufacturer, model.name);
  const hiddenList = await summaryHidden(userId, family);
  const hidden = new Set(hiddenList);
  const extras = hideExtras(allExtras, hidden);
  const view: View = template.custom
    ? "summary"
    : sp.view === "fields"
      ? "fields"
      : sp.view === "sheet"
        ? "sheet"
        : "summary";
  const tier = sp.tier === "all" ? "all" : "main";
  const path = `/garage/${id}/setups/${setupId}`;
  const readOnly = !setup.isMaster;

  const values = await db
    .select()
    .from(setupValues)
    .where(eq(setupValues.setupId, setupId));
  const initial: SheetValues = {};
  for (const v of values)
    if (v.value !== null) initial[valueKey(v.fieldId, v.corner)] = v.value;

  const title = setup.isMaster
    ? "Master"
    : `v${setup.versionNo} · ${setup.name}`;
  const sub = setup.isMaster
    ? "Working setup: edits save as you go"
    : [setup.track, setup.eventDate?.toISOString().slice(0, 10)]
        .filter(Boolean)
        .join(" · ") || "Saved version (read-only)";

  return (
    <main
      className={`mx-auto min-h-screen bg-surface-0 px-4 py-6 ${view === "sheet" ? "max-w-[1500px]" : view === "summary" && hasExtras(extras) ? "max-w-6xl" : "max-w-3xl"}`}
    >
      {/* Catalog suggestions for shock oil, springs, diff… boxes (custom sheets add their own) */}
      {!template.custom && <PickLists picks={extras.picks} />}
      <PageHeader
        back={`/garage/${id}`}
        eyebrow={`${car.name} · ${model.manufacturer} ${model.name}`}
        title={title}
        sub={sub}
      />

      <nav
        className={`mb-4 inline-flex rounded-md border border-line bg-surface-1 p-0.5 text-sm ${template.custom ? "hidden" : ""}`}
      >
        {(["summary", "sheet", "fields"] as const).map((v) => (
          <Link
            key={v}
            href={`${path}?view=${v}`}
            className={`rounded px-3.5 py-1.5 font-medium ${view === v ? "bg-surface-2 text-ink-primary" : "text-ink-muted hover:text-ink-secondary"}`}
          >
            {v === "summary"
              ? "Summary"
              : v === "sheet"
                ? readOnly
                  ? "Sheet"
                  : "Edit sheet"
                : "All fields"}
          </Link>
        ))}
      </nav>

      {!setup.isMaster && (
        <div className="mb-4">
          <VersionActions
            garageCarId={id}
            versionId={setupId}
            versionNo={setup.versionNo ?? 0}
          />
          {setup.notes && (
            <p className="mt-2 text-sm text-ink-secondary">{setup.notes}</p>
          )}
        </div>
      )}

      {template.custom && view === "summary" ? (
        <CustomSection
          garageCarId={id}
          chassisId={chassisId}
          templateId={template.id}
          setupId={setupId}
          path={path}
          isMaster={setup.isMaster}
          values={initial}
          compareId={sp.compare && isUuid(sp.compare) ? sp.compare : null}
          extras={extras}
        />
      ) : !template.sheetName ? (
        <p className="text-sm text-ink-secondary">
          No setup sheet yet.{" "}
          <Link href={`/admin/models/${chassisId}`} className="text-accent">
            Upload it in Admin
          </Link>
          .
        </p>
      ) : view === "summary" ? (
        await (async () => {
          const items = await summaryItems(template.id);
          const donor = await summaryDonor(template);
          return (
            <>
              <SummaryChooser
                family={family}
                familyLabel={`${model.manufacturer} ${model.name.replace(/\s*(?:'|’)?\d{2}(?:\d{2})?\s*$/, "").trim() || model.name}`}
                groups={chooserGroups(items, allExtras)}
                hidden={hiddenList}
                path={path}
                borrowedFrom={donor?.label ?? null}
              />
              <WithExtras
                main={
                  <SummaryView
                    items={items.filter((i) => !hidden.has(valueKeyOf(i.zone, i.label)))}
                    values={initial}
                    adminHref={`/admin/models/${chassisId}`}
                    drawing={await getDrawing(chassisId)}
                  />
                }
                side={hasExtras(extras) ? <SummaryExtrasView extras={extras} values={initial} editable={setup.isMaster} setupId={setupId} path={path} /> : null}
              />
            </>
          );
        })()
      ) : view === "sheet" ? (
        <SheetSection
          templateId={template.id}
          setupId={setupId}
          path={path}
          initial={initial}
          readOnly={readOnly}
        />
      ) : (
        <FieldsSection
          setupId={setupId}
          path={path}
          tier={tier}
          readOnly={readOnly}
        />
      )}
    </main>
  );
}

async function SheetSection(props: {
  templateId: string;
  setupId: string;
  path: string;
  initial: SheetValues;
  readOnly: boolean;
}) {
  const [pages, widgets] = await Promise.all([
    db
      .select({
        pageIndex: sheetPages.pageIndex,
        width: sheetPages.width,
        height: sheetPages.height,
      })
      .from(sheetPages)
      .where(eq(sheetPages.templateId, props.templateId))
      .orderBy(asc(sheetPages.pageIndex)),
    db
      .select()
      .from(sheetWidgets)
      .where(eq(sheetWidgets.templateId, props.templateId)),
  ]);
  return (
    <SheetView
      templateId={props.templateId}
      pages={pages}
      widgets={widgets as SheetWidget[]}
      initialValues={props.initial}
      setupId={props.setupId}
      path={props.path}
      readOnly={props.readOnly}
    />
  );
}

async function FieldsSection({
  setupId,
  path,
  tier,
  readOnly,
}: {
  setupId: string;
  path: string;
  tier: "main" | "all";
  readOnly: boolean;
}) {
  const data = await getSetupData(setupId);
  if (!data) return null;
  return (
    <div className={readOnly ? "pointer-events-none opacity-90" : ""}>
      <AllFields
        sections={data.sections}
        setupId={setupId}
        path={path}
        tier={tier}
        hrefFor={(t) => `${path}?view=fields${t === "all" ? "&tier=all" : ""}`}
      />
    </div>
  );
}

async function CustomSection(props: {
  garageCarId: string;
  chassisId: string;
  templateId: string;
  setupId: string;
  path: string;
  isMaster: boolean;
  values: SheetValues;
  compareId: string | null;
  extras: SummaryExtras;
}) {
  const [areas, drawing, versions] = await Promise.all([
    loadCustomAreas(props.templateId),
    getDrawing(props.chassisId),
    props.isMaster ? listVersions(props.garageCarId) : Promise.resolve([]),
  ]);
  const cmp = props.compareId
    ? (versions.find((v) => v.id === props.compareId) ?? null)
    : null;
  const compare = cmp
    ? { label: `v${cmp.versionNo}`, values: await setupValueMap(cmp.id) }
    : null;
  const empty = areas.every((a) => a.fields.length === 0);

  if (!props.isMaster)
    return (
      <CustomSheet
        mode="view"
        areas={areas}
        drawing={drawing}
        values={props.values}
        extras={props.extras}
      />
    );
  return (
    <div className="space-y-4">
      {empty && (
        <p className="rounded-md border border-warn/40 bg-warn/5 p-3 text-sm text-ink-secondary">
          This sheet has no settings yet.{" "}
          <Link
            href={`/admin/models/${props.chassisId}/builder`}
            className="text-accent"
          >
            Add them in the layout editor
          </Link>
          .
        </p>
      )}
      <div className="rounded-md border border-accent/40 bg-surface-1 p-3">
        <SaveVersionForm
          garageCarId={props.garageCarId}
          nextVersion={(versions[0]?.versionNo ?? 0) + 1}
          defaults={{
            name: "",
            track: "",
            eventDate: new Date().toISOString().slice(0, 10),
          }}
          versionsBase={`/garage/${props.garageCarId}/setups`}
        />
      </div>
      <CompareBar
        garageCarId={props.garageCarId}
        path={props.path}
        versions={versions.map((v) => ({
          id: v.id,
          versionNo: v.versionNo ?? 0,
          name: v.name,
        }))}
        current={cmp?.id ?? null}
      />
      <CustomSheet
        mode="edit"
        areas={areas}
        drawing={drawing}
        values={props.values}
        setupId={props.setupId}
        path={props.path}
        compare={compare}
        extras={props.extras}
      />
    </div>
  );
}

/** What a racer has hidden on the Summary for a model family (none if the preferences table isn't there yet). */
async function summaryHidden(userId: string, family: string): Promise<string[]> {
  try {
    const [r] = await rows<{ hidden: unknown }>(sql`SELECT hidden FROM summary_prefs WHERE user_id = ${userId} AND family = ${family}`);
    return Array.isArray(r?.hidden) ? (r.hidden as unknown[]).filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** The chooser's lists: the values around the drawing, then each box beside it with its values. */
function chooserGroups(items: SummaryItem[], x: SummaryExtras): ChooserGroup[] {
  const around: ChooserGroup = {
    title: "Around the drawing",
    items: items.map((i) => ({ key: valueKeyOf(i.zone, i.label), label: `${i.label} (${ZONE_LABEL[i.zone] ?? i.zone})` })),
  };
  const boxes: ChooserGroup = { title: "Beside it", items: [] };
  if (x.gearing) boxes.items.push({ key: boxKeyOf("gearing"), label: "Gearing" });
  for (const k of BLOCK_KEYS) {
    if (!x.blocks[k]) continue;
    boxes.items.push({ key: boxKeyOf(k), label: BLOCKS[k].label });
    for (const f of BLOCKS[k].fields)
      if (!(x.off[k] ?? []).includes(f.key)) boxes.items.push({ key: fieldKeyOf(k, f.key), label: f.label, indent: true });
  }
  return [around, boxes];
}
