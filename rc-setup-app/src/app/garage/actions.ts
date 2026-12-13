"use server";

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { carModels, catalogParts, garageCars, setups, setupValues } from "@/db/schema";
import { currentUserId, visibleTo } from "@/lib/currentUser";
import { isUuid } from "@/lib/rows";

type Res = { ok?: boolean; error?: string; id?: string };
export type CarInput = {
  name: string;
  carClass: string;
  body: string;
  notes: string;
  chassisModelId: string;
  motorId: string | null; // a catalog part (everyone's or the racer's own)
  escId: string | null;
};

const line = (s: unknown, n: number) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n) || null;

function refresh(id?: string) {
  revalidatePath("/garage");
  if (id) revalidatePath(`/garage/${id}`);
  revalidatePath("/racer");
  revalidatePath("/settings");
}

/** Validate a car form against what the racer can use: a visible chassis, and a motor/ESC from the catalog they can see. */
async function clean(userId: string, input: CarInput) {
  const name = line(input.name, 40);
  if (!name) return { error: "Give the car a name, e.g. 25.5 TC" } as const;
  if (!isUuid(input.chassisModelId))
    return { error: "Pick the chassis it's built on" } as const;
  const [chassis] = await db
    .select({ id: carModels.id })
    .from(carModels)
    .where(
      and(eq(carModels.id, input.chassisModelId), visibleTo(carModels, userId)),
    );
  if (!chassis) return { error: "Pick the chassis it's built on" } as const;
  const partIds = [input.motorId, input.escId].filter(
    (x): x is string => !!x && isUuid(x),
  );
  const visible = partIds.length
    ? await db
        .select({ id: catalogParts.id, category: catalogParts.category })
        .from(catalogParts)
        .where(
          and(
            inArray(catalogParts.id, partIds),
            or(isNull(catalogParts.ownerId), eq(catalogParts.ownerId, userId)),
          ),
        )
    : [];
  const okPart = (id: string | null, category: string) =>
    id && visible.some((p) => p.id === id && p.category === category) ? id : null;
  return {
    values: {
      name,
      carClass: line(input.carClass, 40),
      body: line(input.body, 60),
      notes:
        String(input.notes ?? "")
          .trim()
          .slice(0, 2000) || null,
      chassisModelId: chassis.id,
      motorId: okPart(input.motorId, "motors"),
      escId: okPart(input.escId, "escs"),
    },
  } as const;
}

export async function createGarageCar(input: CarInput): Promise<Res> {
  const userId = await currentUserId();
  const c = await clean(userId, input);
  if ("error" in c) return { error: c.error };
  const [{ n }] = (
    await db.execute(
      sql`SELECT count(*)::int AS n FROM garage_cars WHERE user_id = ${userId}`,
    )
  ).rows as { n: number }[];
  const [car] = await db
    .insert(garageCars)
    .values({ userId, ...c.values, sortOrder: Number(n) })
    .returning({ id: garageCars.id });
  refresh();
  return { ok: true, id: car.id };
}

/** Versions a car has saved: its chassis is fixed once there are any (they use that chassis's sheet). */
async function versionCount(carId: string) {
  const [{ n }] = (
    await db.execute(
      sql`SELECT count(*)::int AS n FROM setups WHERE garage_car_id = ${carId} AND version_no IS NOT NULL`,
    )
  ).rows as { n: number }[];
  return Number(n);
}

export async function updateGarageCar(
  id: string,
  input: CarInput,
): Promise<Res> {
  if (!isUuid(id)) return { error: "Unknown car" };
  const userId = await currentUserId();
  const [car] = await db
    .select()
    .from(garageCars)
    .where(and(eq(garageCars.id, id), eq(garageCars.userId, userId)));
  if (!car) return { error: "Unknown car" };
  const c = await clean(userId, input);
  if ("error" in c) return { error: c.error };
  if (c.values.chassisModelId !== car.chassisModelId) {
    if (await versionCount(id))
      return {
        error:
          "This car has setup versions on its chassis, so the chassis can't change. Add a new car instead.",
      };
    // An unused master moves to the new chassis (its values belonged to the old sheet)
    const masters = await db
      .select({ id: setups.id })
      .from(setups)
      .where(eq(setups.garageCarId, id));
    if (masters.length)
      await db.delete(setupValues).where(
        inArray(
          setupValues.setupId,
          masters.map((m) => m.id),
        ),
      );
    await db
      .update(setups)
      .set({ carModelId: c.values.chassisModelId })
      .where(eq(setups.garageCarId, id));
  }
  await db.update(garageCars).set(c.values).where(eq(garageCars.id, id));
  refresh(id);
  return { ok: true, id };
}

/** Remove a car that has no saved setup versions (its empty master goes with it). */
export async function deleteGarageCar(id: string): Promise<Res> {
  if (!isUuid(id)) return { error: "Unknown car" };
  const userId = await currentUserId();
  const [car] = await db
    .select()
    .from(garageCars)
    .where(and(eq(garageCars.id, id), eq(garageCars.userId, userId)));
  if (!car) return { error: "Unknown car" };
  if (await versionCount(id))
    return {
      error:
        "This car has setup versions, so it stays. Delete its versions first.",
    };
  const rows = await db
    .select({ id: setups.id })
    .from(setups)
    .where(eq(setups.garageCarId, id));
  if (rows.length) {
    await db.delete(setupValues).where(
      inArray(
        setupValues.setupId,
        rows.map((r) => r.id),
      ),
    );
    await db.delete(setups).where(eq(setups.garageCarId, id));
  }
  await db.delete(garageCars).where(eq(garageCars.id, id));
  refresh();
  return { ok: true };
}

export async function moveGarageCar(id: string, dir: -1 | 1): Promise<Res> {
  const userId = await currentUserId();
  const list = await db
    .select({ id: garageCars.id })
    .from(garageCars)
    .where(eq(garageCars.userId, userId))
    .orderBy(garageCars.sortOrder, garageCars.createdAt);
  const i = list.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  for (const [n, c] of list.entries())
    await db
      .update(garageCars)
      .set({ sortOrder: n })
      .where(eq(garageCars.id, c.id));
  refresh();
  return { ok: true };
}

/** Save the garage's card order (the ids in the order to show them). Only the racer's own cars. */
export async function setGarageOrder(ids: string[]): Promise<Res> {
  const userId = await currentUserId();
  const mine = await db
    .select({ id: garageCars.id })
    .from(garageCars)
    .where(eq(garageCars.userId, userId))
    .orderBy(garageCars.sortOrder, garageCars.createdAt);
  const own = new Set(mine.map((c) => c.id));
  const wanted = ids.filter((id, i) => own.has(id) && ids.indexOf(id) === i);
  // Cars missing from the list (added in another tab) keep their place at the end
  const order = [
    ...wanted,
    ...mine.map((c) => c.id).filter((id) => !wanted.includes(id)),
  ];
  for (const [n, id] of order.entries())
    await db
      .update(garageCars)
      .set({ sortOrder: n })
      .where(and(eq(garageCars.id, id), eq(garageCars.userId, userId)));
  refresh();
  return { ok: true };
}

/**
 * Copy a car: same chassis, class, body, motor, ESC, notes and photo, plus its current setup (the Master, or
 * the latest version if it has no Master) as the new car's Master. Saved versions, transponders and run logs
 * stay with the original. The copy goes right after the original.
 */
export async function copyGarageCar(id: string): Promise<Res> {
  const userId = await currentUserId();
  if (!isUuid(id)) return { error: "That car isn't in your garage" };
  const [src] = await db
    .select()
    .from(garageCars)
    .where(and(eq(garageCars.id, id), eq(garageCars.userId, userId)));
  if (!src) return { error: "That car isn't in your garage" };

  const [car] = await db
    .insert(garageCars)
    .values({
      userId,
      chassisModelId: src.chassisModelId,
      name: `${src.name} (copy)`.slice(0, 60),
      carClass: src.carClass,
      body: src.body,
      notes: src.notes,
      motorId: src.motorId,
      escId: src.escId,
      sortOrder: src.sortOrder,
    })
    .returning({ id: garageCars.id });

  await db.execute(sql`
    INSERT INTO car_photos (garage_car_id, image, content_type, width, height, original, original_type, updated_at)
    SELECT ${car.id}, image, content_type, width, height, original, original_type, now()
      FROM car_photos WHERE garage_car_id = ${src.id}`);

  // The setup to start from: the Master, else the newest version
  const [from] = (
    await db.execute(sql`
      SELECT id FROM setups
       WHERE user_id = ${userId} AND garage_car_id = ${src.id} AND (is_master OR version_no IS NOT NULL)
       ORDER BY is_master DESC, version_no DESC NULLS LAST
       LIMIT 1`)
  ).rows as { id: string }[];
  if (from) {
    const [master] = await db
      .insert(setups)
      .values({
        userId,
        carModelId: src.chassisModelId,
        garageCarId: car.id,
        isMaster: true,
        kind: "base",
        name: "Master",
      })
      .returning({ id: setups.id });
    await db.execute(sql`
      INSERT INTO setup_values (setup_id, field_id, corner, value)
      SELECT ${master.id}, field_id, corner, value FROM setup_values
       WHERE setup_id = ${from.id} AND value IS NOT NULL`);
  }

  // Place it right after the original
  const mine = await db
    .select({ id: garageCars.id })
    .from(garageCars)
    .where(eq(garageCars.userId, userId))
    .orderBy(garageCars.sortOrder, garageCars.createdAt);
  const order = mine.map((c) => c.id).filter((x) => x !== car.id);
  order.splice(order.indexOf(src.id) + 1, 0, car.id);
  for (const [n, cid] of order.entries())
    await db
      .update(garageCars)
      .set({ sortOrder: n })
      .where(and(eq(garageCars.id, cid), eq(garageCars.userId, userId)));
  refresh();
  return { ok: true, id: car.id };
}
