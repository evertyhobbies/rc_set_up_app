"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { setupValues, cars } from "@/db/schema";
import { ownedCar, ownedSetup } from "@/lib/currentUser";

export async function saveValue(
  setupId: string,
  fieldId: string,
  corner: "FL" | "FR" | "RL" | "RR" | "L" | "R" | null,
  value: string,
  path: string
) {
  // Only your own setups, and saved versions are snapshots (read-only)
  const setup = await ownedSetup(setupId);
  if (!setup || setup.versionNo !== null) return;
  const cornerCondition = corner ? eq(setupValues.corner, corner) : isNull(setupValues.corner);

  const [existing] = await db
    .select()
    .from(setupValues)
    .where(and(eq(setupValues.setupId, setupId), eq(setupValues.fieldId, fieldId), cornerCondition));

  if (existing) {
    await db
      .update(setupValues)
      .set({ value: value === "" ? null : value })
      .where(eq(setupValues.id, existing.id));
  } else if (value !== "") {
    await db.insert(setupValues).values({ setupId, fieldId, corner: corner ?? undefined, value });
  }

  revalidatePath(path);
}

export async function updateCarBodyStyle(carId: string, bodyStyle: string, path: string) {
  if (!(await ownedCar(carId))) return;
  await db.update(cars).set({ bodyStyle }).where(eq(cars.id, carId));
  revalidatePath(path);
}
