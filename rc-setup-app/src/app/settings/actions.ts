"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { currentUserId } from "@/lib/currentUser";
import { normalizePrefs, type DisplayPrefs } from "@/lib/theme";

/** Save your display preferences (background and accent). */
export async function saveDisplayPrefs(p: DisplayPrefs) {
  const prefs = normalizePrefs(p);
  await db.update(users).set({ prefs }).where(eq(users.id, await currentUserId()));
  revalidatePath("/", "layout");
  return prefs;
}
