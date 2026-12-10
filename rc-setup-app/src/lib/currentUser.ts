import "server-only";
import { and, asc, eq, isNull, or, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { carModels, cars, setupTemplates, setups, users } from "@/db/schema";
import { auth } from "@/auth";
import { cookies } from "next/headers";
import { DEFAULT_PREFS, normalizePrefs, type DisplayPrefs } from "./theme";

export type CurrentUser = { id: string; role: string; name: string | null; email: string | null; image: string | null };

export class NotSignedIn extends Error {
  constructor() {
    super("Sign in first");
  }
}

const cols = { id: users.id, role: users.role, name: users.name, email: users.email, image: users.image };

/**
 * The signed-in racer (from the Google sign-in session). Every personal query
 * goes through here. Local development without login configured falls back to
 * the owner (or AS_USER_ID); on Vercel a session is always required.
 */
export const sessionUser = cache(async (): Promise<CurrentUser> => {
  const loginConfigured = !!process.env.AUTH_GOOGLE_ID || !!process.env.VERCEL;
  if (loginConfigured) {
    const session = await auth();
    const id = (session?.user as { id?: string } | undefined)?.id;
    if (!id) throw new NotSignedIn();
    const [u] = await db.select(cols).from(users).where(eq(users.id, id));
    if (!u || u.role === "disabled") throw new NotSignedIn();
    return u;
  }

  // Local testing only: act as another racer
  if (process.env.AS_USER_ID) {
    const [t] = await db.select(cols).from(users).where(eq(users.id, process.env.AS_USER_ID));
    if (t) return t;
  }
  const [u] = await db.select(cols).from(users).where(eq(users.role, "admin")).orderBy(asc(users.createdAt)).limit(1);
  if (u) return u;
  const [created] = await db.insert(users).values({ name: "Owner", role: "admin" }).returning(cols);
  return created;
});

/** The shared demo racer an admin can preview the app as: a regular racer account with no admin rights. */
export const DEMO_EMAIL = "demo-racer@rc-setup.app";
export const PREVIEW_COOKIE = "rcs_preview";
export async function demoUser(): Promise<CurrentUser> {
  const [u] = await db.select(cols).from(users).where(eq(users.email, DEMO_EMAIL));
  if (u) return u;
  const [created] = await db
    .insert(users)
    .values({ name: "Demo Racer", email: DEMO_EMAIL, role: "racer" })
    .onConflictDoNothing()
    .returning(cols);
  return created ?? (await db.select(cols).from(users).where(eq(users.email, DEMO_EMAIL)))[0];
}

/** Whether an admin is previewing the app as the demo racer (and who they really are). */
export const previewing = cache(async (): Promise<CurrentUser | null> => {
  const real = await sessionUser();
  if (real.role !== "admin") return null;
  const jar = await cookies();
  return jar.get(PREVIEW_COOKIE)?.value === "demo" ? real : null;
});

/**
 * The racer every page and query acts as: the signed-in racer, or the demo racer while an admin
 * previews the app as a regular racer (App Setup → Preview as a racer).
 */
export const currentUser = cache(async (): Promise<CurrentUser> => {
  const real = await sessionUser();
  if (await previewing()) return demoUser();
  return real;
});

/** Your display preferences; the defaults if you're signed out or they can't be read (e.g. before migration 0019). */
export const currentPrefs = cache(async (): Promise<DisplayPrefs> => {
  try {
    const me = await currentUser();
    const [u] = await db.select({ prefs: users.prefs }).from(users).where(eq(users.id, me.id));
    return normalizePrefs(u?.prefs);
  } catch {
    return DEFAULT_PREFS;
  }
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
  const [t] = await db
    .select({ carModelId: setupTemplates.carModelId, ownerId: setupTemplates.ownerId })
    .from(setupTemplates)
    .where(eq(setupTemplates.id, templateId));
  if (!t) return false;
  // A racer's own sheet: only they change it
  if (t.ownerId) return t.ownerId === (await currentUser()).id;
  return canEditModel(t.carModelId);
}

/** Whether the current racer can see a model (system, or their own). */
export async function canSeeModel(carModelId: string) {
  const me = await currentUser();
  const [m] = await db.select({ ownerId: carModels.ownerId }).from(carModels).where(eq(carModels.id, carModelId));
  return !!m && (m.ownerId === null || m.ownerId === me.id);
}

export async function canSeeTemplate(templateId: string) {
  const [t] = await db
    .select({ carModelId: setupTemplates.carModelId, ownerId: setupTemplates.ownerId })
    .from(setupTemplates)
    .where(eq(setupTemplates.id, templateId));
  if (!t) return false;
  if (t.ownerId) return t.ownerId === (await currentUser()).id;
  return canSeeModel(t.carModelId);
}

/**
 * What the current racer may do with a model's files: "edit" (admins for shared models, owners for their own),
 * "submit" (any racer, on a shared model: goes to an admin for review), or null.
 */
export async function fileAccess(carModelId: string): Promise<"edit" | "submit" | null> {
  const me = await currentUser();
  const [m] = await db.select({ ownerId: carModels.ownerId }).from(carModels).where(eq(carModels.id, carModelId));
  if (!m) return null;
  if (m.ownerId === me.id || (m.ownerId === null && me.role === "admin")) return "edit";
  return m.ownerId === null ? "submit" : null;
}
