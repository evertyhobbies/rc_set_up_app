import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { setupTemplates, sheetWidgets, templateFields, templateSections } from "@/db/schema";
import { rows } from "./rows";

/**
 * Layouts: each chassis has a default setup sheet + Summary layout (set up by an admin in App Setup). A racer
 * can copy it into their own version ("personal" template), change it, and go back to the default any time.
 * Every car of theirs on that chassis uses their version, unless a car has its own sheet picked in the Garage.
 */

/** The racer's own version of a chassis's layout, if they've made one. */
export async function personalTemplate(userId: string, carModelId: string) {
  const [t] = await db
    .select()
    .from(setupTemplates)
    .where(
      and(
        eq(setupTemplates.carModelId, carModelId),
        eq(setupTemplates.ownerId, userId),
        eq(setupTemplates.personal, true),
        isNull(setupTemplates.retiredAt),
      ),
    )
    .orderBy(desc(setupTemplates.createdAt))
    .limit(1);
  return t ?? null;
}

/** A fingerprint of a layout: changes whenever its boxes, Summary boxes or blocks change. */
export async function layoutHash(templateId: string) {
  const [r] = await rows<{ h: string }>(sql`
    SELECT md5(concat_ws('|',
      (SELECT string_agg(concat_ws(',', s.key, s.label, s.sort_order, s.crop_page, s.crop_x, s.crop_y, s.crop_w, s.crop_h), ';' ORDER BY s.key)
         FROM template_sections s WHERE s.template_id = t.id),
      (SELECT string_agg(concat_ws(',', s.key, f.key, f.label, f.unit, f.type, f.scope, f.tier, f.options::text, f.side, f.formula, f.sort_order), ';' ORDER BY s.key, f.key)
         FROM template_fields f JOIN template_sections s ON s.id = f.section_id WHERE s.template_id = t.id),
      (SELECT string_agg(concat_ws(',', z.zone, z.pdf_field, z.label, z.unit, z.sort_order), ';' ORDER BY z.sort_order, z.pdf_field)
         FROM summary_slots z WHERE z.template_id = t.id),
      (SELECT count(*)::text FROM sheet_widgets w WHERE w.template_id = t.id),
      t.sheet_name, t.custom::text, t.gearing::text, t.blocks::text)) AS h
      FROM setup_templates t WHERE t.id = ${templateId}`);
  return r?.h ?? "";
}

/**
 * Copy a layout into a new template for a racer: sections, boxes, the PDF sheet's pages and widgets, the
 * Summary boxes and blocks. Box keys stay the same, so values move between the two by key.
 */
export async function copyTemplate(fromId: string, ownerId: string, extra: { personal?: boolean } = {}) {
  const [from] = await db.select().from(setupTemplates).where(eq(setupTemplates.id, fromId));
  if (!from) throw new Error("Layout not found");
  const hash = await layoutHash(fromId);

  const sections = await db.select().from(templateSections).where(eq(templateSections.templateId, fromId));
  const sectionIds = sections.map((s) => s.id);
  const fields = sectionIds.length ? await db.select().from(templateFields).where(inArray(templateFields.sectionId, sectionIds)) : [];
  const widgets = await db.select().from(sheetWidgets).where(eq(sheetWidgets.templateId, fromId));

  const secMap = new Map(sections.map((s) => [s.id, crypto.randomUUID()]));
  const fieldMap = new Map(fields.map((f) => [f.id, crypto.randomUUID()]));
  // Gearing and the Summary blocks name fields by id
  const remap = (v: unknown) => {
    if (v == null) return v;
    let s = JSON.stringify(v);
    for (const [a, b] of fieldMap) s = s.split(a).join(b);
    return JSON.parse(s);
  };

  const [t] = await db
    .insert(setupTemplates)
    .values({
      carModelId: from.carModelId,
      version: 1,
      name: `${from.name} (my version)`,
      sheetName: from.sheetName,
      sheetFilename: from.sheetFilename,
      custom: from.custom,
      gearing: remap(from.gearing),
      blocks: remap(from.blocks),
      ownerId,
      personal: !!extra.personal,
      basedOn: from.id,
      basedOnHash: hash,
    })
    .returning();

  if (sections.length)
    await db.insert(templateSections).values(sections.map(({ id, templateId: _t, ...s }) => ({ ...s, id: secMap.get(id)!, templateId: t.id })));
  for (let i = 0; i < fields.length; i += 400)
    await db
      .insert(templateFields)
      .values(fields.slice(i, i + 400).map(({ id, sectionId, ...f }) => ({ ...f, id: fieldMap.get(id)!, sectionId: secMap.get(sectionId)! })));
  await db.execute(sql`
    INSERT INTO sheet_pages (template_id, page_index, width, height, mime, image_b64)
    SELECT ${t.id}, page_index, width, height, mime, image_b64 FROM sheet_pages WHERE template_id = ${fromId}`);
  for (let i = 0; i < widgets.length; i += 400)
    await db.insert(sheetWidgets).values(
      widgets.slice(i, i + 400).map(({ id: _id, templateId: _t, fieldId, sectionId, ...w }) => ({
        ...w,
        templateId: t.id,
        fieldId: fieldId ? (fieldMap.get(fieldId) ?? null) : null,
        sectionId: sectionId ? (secMap.get(sectionId) ?? null) : null,
      })),
    );
  await db.execute(sql`
    INSERT INTO summary_slots (template_id, zone, pdf_field, label, unit, sort_order)
    SELECT ${t.id}, zone, pdf_field, label, unit, sort_order FROM summary_slots WHERE template_id = ${fromId}`);
  return t;
}

/**
 * Move the values a racer's cars hold on one layout onto another layout's boxes with the same key.
 * `overwrite` replaces what's already there (going back to a layout used before); otherwise existing values win.
 */
export async function carryValues(userId: string, garageCarIds: string[], fromTemplateId: string, toTemplateId: string, overwrite = false) {
  if (!garageCarIds.length || fromTemplateId === toTemplateId) return;
  const cars = sql.join(garageCarIds.map((id) => sql`${id}::uuid`), sql`, `);
  const pairs = sql`
      FROM setup_values v
      JOIN setups s ON s.id = v.setup_id AND s.user_id = ${userId} AND s.garage_car_id IN (${cars})
      JOIN template_fields f ON f.id = v.field_id
      JOIN template_sections fs ON fs.id = f.section_id AND fs.template_id = ${fromTemplateId}
      JOIN template_sections ns ON ns.template_id = ${toTemplateId}
      JOIN template_fields nf ON nf.section_id = ns.id AND nf.key = f.key`;
  if (overwrite)
    await db.execute(sql`
      DELETE FROM setup_values x USING (SELECT v.setup_id, nf.id AS field_id, v.corner ${pairs} WHERE v.value IS NOT NULL) p
       WHERE x.setup_id = p.setup_id AND x.field_id = p.field_id AND x.corner IS NOT DISTINCT FROM p.corner`);
  await db.execute(sql`
    INSERT INTO setup_values (setup_id, field_id, corner, value)
    SELECT DISTINCT ON (v.setup_id, nf.id, v.corner) v.setup_id, nf.id, v.corner, v.value ${pairs}
     WHERE v.value IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM setup_values x
                        WHERE x.setup_id = v.setup_id AND x.field_id = nf.id AND x.corner IS NOT DISTINCT FROM v.corner)`);
}

/** The racer's cars on a chassis that follow the chassis layout (no sheet of their own picked). */
export async function carsOnLayout(userId: string, carModelId: string) {
  return (
    await rows<{ id: string }>(sql`
      SELECT id FROM garage_cars WHERE user_id = ${userId} AND chassis_model_id = ${carModelId} AND template_id IS NULL`)
  ).map((r) => r.id);
}
