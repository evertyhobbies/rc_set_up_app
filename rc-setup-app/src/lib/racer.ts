import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { carModels, racerSettings, transponderBrands, transponders } from "@/db/schema";

export type RacerSettings = typeof racerSettings.$inferSelect;
export type Transponder = typeof transponders.$inferSelect;

export const DEFAULT_SETTINGS: RacerSettings = {
  id: "me",
  trackSlug: null,
  trackName: null,
  eventId: null,
  eventName: null,
  eventDate: null,
  turnaroundSec: 90,
  alertMin: 10,
  tireSauceMin: null,
  updatedAt: new Date(0),
};

export async function getRacerSettings(): Promise<RacerSettings> {
  const [row] = await db.select().from(racerSettings).where(eq(racerSettings.id, "me"));
  return row ?? DEFAULT_SETTINGS;
}

export async function listTransponders() {
  return db.select().from(transponders).orderBy(asc(transponders.sortOrder), asc(transponders.createdAt));
}

/** Models the racer can link a transponder to (labels like "Xray X4 '26"). */
export async function modelChoices() {
  const ms = await db
    .select({ id: carModels.id, manufacturer: carModels.manufacturer, name: carModels.name })
    .from(carModels)
    .orderBy(asc(carModels.manufacturer), asc(carModels.name));
  return ms.map((m) => ({ id: m.id, label: `${m.manufacturer} ${m.name}` }));
}

export async function listBrands() {
  return db.select().from(transponderBrands).orderBy(asc(transponderBrands.sortOrder), asc(transponderBrands.name));
}
