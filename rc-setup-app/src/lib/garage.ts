import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { carModels, garageCars } from "@/db/schema";
import { currentUserId } from "./currentUser";
import { isUuid } from "./rows";

/** A garage car with its chassis. */
export type GarageCar = {
  id: string;
  name: string;
  carClass: string | null;
  body: string | null;
  notes: string | null;
  motorPartId: string | null;
  escPartId: string | null;
  chassisId: string;
  templateId: string | null; // the sheet picked for this car (null = the chassis's own)
  chassis: string; // "Xray X4 '26"
  chassisType: string;
  scale: string | null;
};

const cols = {
  id: garageCars.id,
  name: garageCars.name,
  carClass: garageCars.carClass,
  body: garageCars.body,
  notes: garageCars.notes,
  motorPartId: garageCars.motorPartId,
  escPartId: garageCars.escPartId,
  chassisId: garageCars.chassisModelId,
  templateId: garageCars.templateId,
  manufacturer: carModels.manufacturer,
  model: carModels.name,
  chassisType: carModels.carClass,
  scale: carModels.scale,
};

type Row = { manufacturer: string; model: string } & Omit<GarageCar, "chassis">;
const shape = ({ manufacturer, model, ...r }: Row): GarageCar => ({
  ...r,
  chassis: `${manufacturer} ${model}`,
});

/** The racer's cars, in their order. */
export async function listGarageCars(userId?: string): Promise<GarageCar[]> {
  const uid = userId ?? (await currentUserId());
  const r = await db
    .select(cols)
    .from(garageCars)
    .innerJoin(carModels, eq(carModels.id, garageCars.chassisModelId))
    .where(eq(garageCars.userId, uid))
    .orderBy(asc(garageCars.sortOrder), asc(garageCars.createdAt));
  return r.map(shape);
}

/** One of the racer's cars, or null. */
export async function getGarageCar(
  id: string,
  userId?: string,
): Promise<GarageCar | null> {
  if (!isUuid(id)) return null;
  const uid = userId ?? (await currentUserId());
  const [r] = await db
    .select(cols)
    .from(garageCars)
    .innerJoin(carModels, eq(carModels.id, garageCars.chassisModelId))
    .where(and(eq(garageCars.id, id), eq(garageCars.userId, uid)));
  return r ? shape(r) : null;
}

/** "25.5 TC · X4 '26" style label, short enough for pickers. */
export const carLabel = (c: Pick<GarageCar, "name" | "chassis">) =>
  c.name === c.chassis ? c.name : `${c.name} · ${c.chassis}`;

/** The racer's cars for pickers: { id, label: "25.5 TC · Xray X4 '26" }. */
export async function carChoices(userId?: string) {
  return (await listGarageCars(userId)).map((c) => ({
    id: c.id,
    label: carLabel(c),
  }));
}

/** The racer's first car on a chassis (for the model admin pages' "open master" links), or null. */
export async function firstCarOn(chassisModelId: string, userId?: string) {
  const uid = userId ?? (await currentUserId());
  const [c] = await db
    .select({ id: garageCars.id })
    .from(garageCars)
    .where(and(eq(garageCars.chassisModelId, chassisModelId), eq(garageCars.userId, uid)))
    .orderBy(asc(garageCars.sortOrder), asc(garageCars.createdAt))
    .limit(1);
  return c?.id ?? null;
}
