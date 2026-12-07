"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { invites, users } from "@/db/schema";
import { currentUser, isUuid } from "@/lib/racersGuard";

async function requireAdmin() {
  const me = await currentUser();
  if (me.role !== "admin") throw new Error("Admins only");
  return me;
}

/** Add a Google account email to the invite list. */
export async function inviteRacer(email: string, note: string) {
  const me = await requireAdmin();
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: "Enter a full email address" };
  const [already] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${e}`);
  if (already) return { error: "That email already has an account" };
  await db
    .insert(invites)
    .values({ email: e, invitedBy: me.id, note: note.trim().slice(0, 80) || null })
    .onConflictDoUpdate({ target: invites.email, set: { note: note.trim().slice(0, 80) || null } });
  revalidatePath("/admin/racers");
  return { ok: true };
}

/** Remove a pending invite (racers who already signed in are disabled instead). */
export async function revokeInvite(email: string) {
  await requireAdmin();
  await db.delete(invites).where(eq(invites.email, email.trim().toLowerCase()));
  revalidatePath("/admin/racers");
  return { ok: true };
}

/** Turn a racer's access off or back on. Their data stays; you can't disable yourself or other admins. */
export async function setRacerAccess(userId: string, enabled: boolean) {
  const me = await requireAdmin();
  if (!isUuid(userId) || userId === me.id) return { error: "Not allowed" };
  await db
    .update(users)
    .set({ role: enabled ? "racer" : "disabled" })
    .where(and(eq(users.id, userId), ne(users.role, "admin")));
  revalidatePath("/admin/racers");
  return { ok: true };
}
