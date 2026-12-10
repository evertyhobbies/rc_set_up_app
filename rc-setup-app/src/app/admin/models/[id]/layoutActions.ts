"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { setupTemplates } from "@/db/schema";
import { canSeeModel, currentUser } from "@/lib/currentUser";
import { carryValues, carsOnLayout, copyTemplate, personalTemplate } from "@/lib/layouts";
import { isUuid } from "@/lib/rows";
import { templateForModel } from "@/lib/templates";

/**
 * "Customize for me": copy the chassis's default sheet + Summary layout into the racer's own version. Their cars
 * on this chassis switch to it, with every value moving across.
 */
export async function customizeLayout(carModelId: string) {
  if (!isUuid(carModelId) || !(await canSeeModel(carModelId))) throw new Error("Not allowed");
  const me = await currentUser();
  if (!(await personalTemplate(me.id, carModelId))) {
    const def = await templateForModel(carModelId);
    const mine = await copyTemplate(def.id, me.id, { personal: true });
    await carryValues(me.id, await carsOnLayout(me.id, carModelId), def.id, mine.id);
  }
  revalidatePath("/garage", "layout");
  redirect(`/admin/models/${carModelId}`);
}

/**
 * "Reset to default": drop the racer's own version (kept, retired, so saved values stay in the database) and go
 * back to the default. Values move back onto the default's boxes with the same name.
 */
export async function resetLayout(carModelId: string) {
  if (!isUuid(carModelId)) throw new Error("Not allowed");
  const me = await currentUser();
  const mine = await personalTemplate(me.id, carModelId);
  if (mine) {
    const def = await templateForModel(carModelId);
    await carryValues(me.id, await carsOnLayout(me.id, carModelId), mine.id, def.id, true);
    await db.update(setupTemplates).set({ retiredAt: new Date() }).where(eq(setupTemplates.id, mine.id));
  }
  revalidatePath("/garage", "layout");
  redirect(`/admin/models/${carModelId}`);
}
