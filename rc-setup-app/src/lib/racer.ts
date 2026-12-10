import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { carModels, racerSettings, transponderBrands, transponders } from "@/db/schema";
import { currentUserId, visibleTo } from "./currentUser";

export type RacerSettings = typeof racerSettings.$inferSelect;
export type Transponder = typeof transponders.$inferSelect;

/** The current racer's dashboard settings (defaults until they save some). */
export async function getRacerSettings(): Promise<RacerSettings> {
  const userId = await currentUserId();
  const [row] = await db.select().from(racerSettings).where(eq(racerSettings.userId, userId));
  return (
    row ?? {
      userId,
      trackSlug: null,
      trackName: null,
      eventId: null,
      eventName: null,
      eventDate: null,
      turnaroundSec: 90,
      alertMin: 10,
      tireSauceMin: null,
      joinFrom: null,
      joinTo: null,
      joinDays: null,
      updatedAt: new Date(0),
    }
  );
}

/** The current racer's transponders. */
export async function listTransponders() {
  const userId = await currentUserId();
  return db
    .select()
    .from(transponders)
    .where(eq(transponders.userId, userId))
    .orderBy(asc(transponders.sortOrder), asc(transponders.createdAt));
}

/** One of the current racer's transponders by number, or null. */
export async function myTransponder(number: string) {
  const userId = await currentUserId();
  const [t] = await db
    .select()
    .from(transponders)
    .where(and(eq(transponders.userId, userId), eq(transponders.number, number)));
  return t ?? null;
}

/** Models the racer can link a transponder to (system models plus their own), labelled like "Xray X4 '26". */
export async function modelChoices() {
  const userId = await currentUserId();
  const ms = await db
    .select({ id: carModels.id, manufacturer: carModels.manufacturer, name: carModels.name })
    .from(carModels)
    .where(visibleTo(carModels, userId))
    .orderBy(asc(carModels.manufacturer), asc(carModels.name));
  return ms.map((m) => ({ id: m.id, label: `${m.manufacturer} ${m.name}` }));
}

/** Transponder manufacturers: the system list plus the racer's own additions. */
export async function listBrands() {
  const userId = await currentUserId();
  return db
    .select()
    .from(transponderBrands)
    .where(visibleTo(transponderBrands, userId))
    .orderBy(asc(transponderBrands.sortOrder), asc(transponderBrands.name));
}
