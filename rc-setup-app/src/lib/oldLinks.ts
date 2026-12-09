import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { garageCars, setups } from "@/db/schema";
import { currentUserId } from "./currentUser";
import { isUuid } from "./rows";

/** Where an old /models/… link goes now: the setup's car, or your first car on that chassis, or the garage. */
export async function oldModelLink(
  id: string,
  setupId?: string,
  view?: string,
) {
  if (!isUuid(id)) return "/garage";
  const userId = await currentUserId();
  const q =
    view && /^(summary|sheet|fields)$/.test(view) ? `?view=${view}` : "";
  if (setupId && isUuid(setupId)) {
    const [s] = await db
      .select({ car: setups.garageCarId })
      .from(setups)
      .where(and(eq(setups.id, setupId), eq(setups.userId, userId)));
    if (s?.car) return `/garage/${s.car}/setups/${setupId}${q}`;
  }
  const [mine] = await db
    .select({ id: garageCars.id })
    .from(garageCars)
    .where(and(eq(garageCars.id, id), eq(garageCars.userId, userId)));
  if (mine) return `/garage/${mine.id}`;
  const [onChassis] = await db
    .select({ id: garageCars.id })
    .from(garageCars)
    .where(
      and(eq(garageCars.chassisModelId, id), eq(garageCars.userId, userId)),
    )
    .orderBy(asc(garageCars.sortOrder), asc(garageCars.createdAt))
    .limit(1);
  return onChassis ? `/garage/${onChassis.id}` : "/garage";
}
