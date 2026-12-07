import "server-only";
import { and, asc, eq, isNull, or, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { carModels, cars, setupTemplates, setups, users } from "@/db/schema";

export type CurrentUser = { id: string; role: string; name: string | null; email: string | null };

/**
 * The signed-in racer. Until login is added this is the app's owner (the admin
 * user created by migration 0008); every personal query goes through here, so
 * switching to real sessions later only changes this function.
 */
export const currentUser = cache(async (): Promise<CurrentUser> => {
  // Local testing only (never on Vercel): act as another racer
  const as = !process.env.VERCEL ? process.env.AS_USER_ID : undefined;
  if (as) {
    const [t] = await db
      .select({ id: users.id, role: users.role, name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, as));
    if (t) return t;
  }
  const [u] = await db
    .select({ id: users.id, role: users.role, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.role, "admin"))
    .orderBy(asc(users.createdAt))
    .limit(1);
  if (u) return u;
  // Fresh database: create the owner
  const [created] = await db
    .insert(users)
    .values({ name: "Owner", role: "admin" })
    .returning({ id: users.id, role: users.role, name: users.name, email: users.email });
  return created;
});

export async function currentUserId() {
  return (await currentUser()).id;
}

export async function isAdmin() {
  return (await currentUser()).role === "admin";
}

/** Catalog rows a racer can see: the system list plus their own additions. */
export function visibleTo<T extends { ownerId: unknown }>(table: T & { ownerId: Parameters<typeof eq>[0] }, userId: string): SQL {
  return or(isNull(table.ownerId), eq(table.ownerId, userId))!;
}

/** The setup if it belongs to the current racer, else null. */
export async function ownedSetup(setupId: string) {
  const uid = await currentUserId();
  const [s] = await db
    .select()
    .from(setups)
    .where(and(eq(setups.id, setupId), eq(setups.userId, uid)));
  return s ?? null;
}

/** The (legacy) car if it belongs to the current racer, else null. */
export async function ownedCar(carId: string) {
  const uid = await currentUserId();
  const [c] = await db
    .select()
    .from(cars)
    .where(and(eq(cars.id, carId), eq(cars.userId, uid)));
  return c ?? null;
}

/**
 * Whether the current racer may edit a model's catalog data (sheet template,
 * summary layout, files, download link): the admin edits system models, and
 * anyone edits models they added themselves.
 */
export async function canEditModel(carModelId: string) {
  const me = await currentUser();
  const [m] = await db.select({ ownerId: carModels.ownerId }).from(carModels).where(eq(carModels.id, carModelId));
  if (!m) return false;
  return m.ownerId === me.id || (m.ownerId === null && me.role === "admin");
}

export async function canEditTemplate(templateId: string) {
  const [t] = await db.select({ carModelId: setupTemplates.carModelId }).from(setupTemplates).where(eq(setupTemplates.id, templateId));
  return t ? canEditModel(t.carModelId) : false;
}

/** Whether the current racer can see a model (system, or their own). */
export async function canSeeModel(carModelId: string) {
  const me = await currentUser();
  const [m] = await db.select({ ownerId: carModels.ownerId }).from(carModels).where(eq(carModels.id, carModelId));
  return !!m && (m.ownerId === null || m.ownerId === me.id);
}

export async function canSeeTemplate(templateId: string) {
  const [t] = await db.select({ carModelId: setupTemplates.carModelId }).from(setupTemplates).where(eq(setupTemplates.id, templateId));
  return t ? canSeeModel(t.carModelId) : false;
}
