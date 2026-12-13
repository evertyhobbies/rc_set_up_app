"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { currentUserId } from "@/lib/currentUser";
import { rows } from "@/lib/rows";

/** Save what you hide on the Summary for a chassis family (every year of that model shares it). */
export async function saveSummaryHidden(family: string, hidden: string[], path: string) {
  const userId = await currentUserId();
  const f = String(family ?? "").slice(0, 120);
  if (!f) return { error: "Unknown model" };
  const list = [...new Set((hidden ?? []).filter((h) => typeof h === "string" && /^[vbf]:/.test(h)).map((h) => h.slice(0, 160)))].slice(0, 300);
  await rows(sql`
    INSERT INTO summary_prefs (user_id, family, hidden, updated_at) VALUES (${userId}, ${f}, ${JSON.stringify(list)}::jsonb, now())
    ON CONFLICT (user_id, family) DO UPDATE SET hidden = EXCLUDED.hidden, updated_at = now()`);
  if (typeof path === "string" && path.startsWith("/")) revalidatePath(path);
  return { ok: true };
}
