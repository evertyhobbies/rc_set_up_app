"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { setups, setupValues } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { getGarageCar } from "@/lib/garage";
import { copyValues, ensureMaster, saveVersion } from "@/lib/modelSetups";
import { templateForModel } from "@/lib/templates";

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
  const t = await templateForModel(car.chassisId);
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
