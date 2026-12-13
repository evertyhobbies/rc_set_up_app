"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { garageCars, setupTemplates, setups, setupValues } from "@/db/schema";
import { canEditModel, canSeeModel, currentUser, currentUserId } from "@/lib/currentUser";
import { isUuid } from "@/lib/rows";
import { getGarageCar } from "@/lib/garage";
import { copyValues, ensureMaster, saveVersion } from "@/lib/modelSetups";
import { layoutForChassis, templateForCar, templateForModel } from "@/lib/templates";
import { carryValues } from "@/lib/layouts";

export async function saveVersionAction(
  garageCarId: string,
  input: { name: string; track: string; eventDate: string; notes: string },
) {
  const v = await saveVersion(garageCarId, input);
  revalidatePath(`/garage/${garageCarId}`);
  return { id: v.id, versionNo: v.versionNo };
}

async function myVersion(garageCarId: string, versionId: string) {
  const userId = await currentUserId();
  const [v] = await db
    .select()
    .from(setups)
    .where(
      and(
        eq(setups.id, versionId),
        eq(setups.garageCarId, garageCarId),
        eq(setups.userId, userId),
      ),
    );
  return v ?? null;
}

/** Replace the master's values with a saved version's, to work on from there. */
export async function loadIntoMaster(garageCarId: string, versionId: string) {
  const v = await myVersion(garageCarId, versionId);
  const car = await getGarageCar(garageCarId);
  if (!v || !car) throw new Error("Version not found");
  const master = await ensureMaster(garageCarId);
  await copyValues(v.id, master.id);
  const t = await templateForCar(car);
  redirect(
    `/garage/${garageCarId}/setups/${master.id}?view=${t.custom ? "summary" : "sheet"}`,
  );
}

export async function deleteVersion(garageCarId: string, versionId: string) {
  const v = await myVersion(garageCarId, versionId);
  if (!v || v.isMaster) return;
  await db.delete(setupValues).where(eq(setupValues.setupId, v.id));
  await db.delete(setups).where(eq(setups.id, v.id));
  redirect(`/garage/${garageCarId}`);
}

/**
 * Pick the setup sheet a car uses: a sheet from App Setup (any shared chassis's imported PDF), one of your own
 * uploads, or null for the chassis's own. Values already entered carry over to boxes with the same name.
 */
export async function setCarSheet(garageCarId: string, templateId: string | null) {
  const me = await currentUser();
  const car = await getGarageCar(garageCarId);
  if (!car) return { error: "That car isn't in your garage" };
  if (templateId !== null) {
    if (!isUuid(templateId)) return { error: "Unknown sheet" };
    const [t] = await db.select().from(setupTemplates).where(eq(setupTemplates.id, templateId));
    const shared = t && t.ownerId === null && !!t.sheetName && !t.custom;
    const own = t && t.ownerId === me.id;
    if (!shared && !own) return { error: "You can't use that sheet" };
    if (shared && !(await canSeeModel(t.carModelId))) return { error: "You can't use that sheet" };
  }
  const before = await templateForCar(car, me.id);
  // The chassis's layout (your own version, or the default) is what null means: store null for it
  const chassis = await layoutForChassis(car.chassisId, me.id);
  const next = templateId === chassis.id ? null : templateId;
  await db.update(garageCars).set({ templateId: next }).where(and(eq(garageCars.id, car.id), eq(garageCars.userId, me.id)));
  await carryValues(me.id, [car.id], before.id, next ?? chassis.id);
  revalidatePath(`/garage/${car.id}`);
  return { ok: true };
}

/** Your own sheet for this car (made on first use): the editable PDF you upload becomes its layout. */
export async function ownSheetFor(garageCarId: string) {
  const me = await currentUser();
  const car = await getGarageCar(garageCarId);
  if (!car) throw new Error("That car isn't in your garage");
  if (car.templateId) {
    const [t] = await db.select().from(setupTemplates).where(eq(setupTemplates.id, car.templateId));
    if (t?.ownerId === me.id) return t.id;
  }
  const [t] = await db
    .insert(setupTemplates)
    .values({ carModelId: car.chassisId, version: 1, name: `${car.name} — my sheet`, ownerId: me.id })
    .returning();
  await db.update(garageCars).set({ templateId: t.id }).where(and(eq(garageCars.id, car.id), eq(garageCars.userId, me.id)));
  return t.id;
}

/**
 * The chassis's own sheet, for importing a setup sheet PDF from its files (you edit the chassis: admin on a shared
 * one, or it's yours). This car goes back to the chassis's layout so it uses the new sheet.
 */
export async function chassisSheetFor(garageCarId: string) {
  const me = await currentUser();
  const car = await getGarageCar(garageCarId);
  if (!car) throw new Error("That car isn't in your garage");
  if (!(await canEditModel(car.chassisId))) throw new Error("Only the chassis's editor can set its sheet");
  const template = await templateForModel(car.chassisId);
  if (car.templateId) {
    const before = await templateForCar(car, me.id);
    await db.update(garageCars).set({ templateId: null }).where(and(eq(garageCars.id, car.id), eq(garageCars.userId, me.id)));
    const chassis = await layoutForChassis(car.chassisId, me.id);
    await carryValues(me.id, [car.id], before.id, chassis.id);
  }
  return template.id;
}
