import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { invites, users } from "@/db/schema";

/**
 * The racer for a Google account: an existing racer with that email, or a new one
 * created from an invite. Null when the email isn't invited (or the racer is disabled).
 */
export async function racerFor(email: string, name?: string | null, image?: string | null) {
  const e = email.trim().toLowerCase();
  const [existing] = await db.select().from(users).where(sql`lower(${users.email}) = ${e}`);
  if (existing) {
    if (existing.role === "disabled") return null;
    if ((!existing.name || existing.name === "Owner") && name) {
      await db.update(users).set({ name, image: image ?? existing.image }).where(eq(users.id, existing.id));
    }
    return existing;
  }
  const [invite] = await db.select().from(invites).where(eq(invites.email, e));
  if (!invite) return null;
  const [created] = await db.insert(users).values({ email: e, name: name ?? null, image: image ?? null, role: "racer" }).returning();
  await db.update(invites).set({ acceptedAt: new Date() }).where(eq(invites.email, e));
  return created;
}

