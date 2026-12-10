import { sql } from "drizzle-orm";
import { rows } from "@/lib/rows";
import { currentUserId } from "@/lib/currentUser";
import { listCatalogParts } from "@/lib/partsCatalog";
import { pickOptions } from "@/lib/catalogPicks";
import { GarageCards, type CardCar } from "@/components/GarageCards";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  name: string;
  car_class: string | null;
  body: string | null;
  notes: string | null;
  chassis_model_id: string;
  motor_part_id: string | null;
  esc_part_id: string | null;
  manufacturer: string;
  model: string;
  scale: string | null;
  downloads_url: string | null;
  motor: string | null;
  esc: string | null;
  versions: number;
  latest: string | null;
  latest_date: string | null;
  files: number;
  transponders: { number: string; alias: string | null }[] | null;
  photo_v: number | null;
};

/** Your cars: each a name/class on a catalog chassis, with its setups, chips and manuals. */
export default async function GaragePage({
  searchParams,
}: {
  searchParams: Promise<{ add?: string }>;
}) {
  const { add } = await searchParams;
  const userId = await currentUserId();
  const [cars, chassis, parts, bodies, allTx] = await Promise.all([
    rows<Row>(sql`
      SELECT g.id, g.name, g.car_class, g.body, g.notes, g.chassis_model_id, g.motor_part_id, g.esc_part_id,
             m.manufacturer, m.name AS model, m.scale, m.downloads_url,
             trim(coalesce(pm.brand, '') || ' ' || pm.name) AS motor, trim(coalesce(pe.brand, '') || ' ' || pe.name) AS esc,
             (SELECT count(*)::int FROM setups s WHERE s.garage_car_id = g.id AND s.version_no IS NOT NULL) AS versions,
             (SELECT 'v' || s.version_no || ' · ' || s.name FROM setups s
               WHERE s.garage_car_id = g.id AND s.version_no IS NOT NULL ORDER BY s.version_no DESC LIMIT 1) AS latest,
             (SELECT to_char(s.event_date, 'Mon DD, YYYY') FROM setups s
               WHERE s.garage_car_id = g.id AND s.version_no IS NOT NULL ORDER BY s.version_no DESC LIMIT 1) AS latest_date,
             (SELECT count(*)::int FROM model_files f WHERE f.car_model_id = m.id AND f.status = 'approved') AS files,
             (SELECT (extract(epoch FROM p.updated_at) * 1000)::bigint FROM car_photos p WHERE p.garage_car_id = g.id) AS photo_v,
             (SELECT json_agg(json_build_object('number', t.number, 'alias', t.class_label) ORDER BY t.sort_order)
                FROM transponders t WHERE t.garage_car_id = g.id AND t.user_id = ${userId}) AS transponders
        FROM garage_cars g
        JOIN car_models m ON m.id = g.chassis_model_id
        LEFT JOIN parts pm ON pm.id = g.motor_part_id
        LEFT JOIN parts pe ON pe.id = g.esc_part_id
       WHERE g.user_id = ${userId}
       ORDER BY g.sort_order, g.created_at`),
    rows<{
      id: string;
      manufacturer: string;
      name: string;
      type: string;
      scale: string | null;
    }>(sql`
      SELECT id, manufacturer, name, car_class AS type, scale FROM car_models
       WHERE owner_id IS NULL OR owner_id = ${userId}
       ORDER BY lower(manufacturer), lower(name)`),
    rows<{ id: string; category: string; label: string }>(sql`
      SELECT id, category, trim(coalesce(brand, '') || ' ' || name) AS label FROM parts
       WHERE user_id = ${userId} AND category IN ('motors', 'escs') AND NOT retired
       ORDER BY lower(coalesce(brand, '')), lower(name)`),
    listCatalogParts(userId, "bodies"),
    rows<{ number: string; class_label: string | null; garage_car_id: string | null }>(sql`
      SELECT number, class_label, garage_car_id FROM transponders WHERE user_id = ${userId} ORDER BY sort_order`),
  ]);

  const list: CardCar[] = cars.map((c) => ({
    id: c.id,
    name: c.name,
    carClass: c.car_class ?? "",
    body: c.body ?? "",
    notes: c.notes ?? "",
    chassisModelId: c.chassis_model_id,
    motorPartId: c.motor_part_id,
    escPartId: c.esc_part_id,
    versions: c.versions,
    chassis: `${c.manufacturer} ${c.model}`,
    manufacturer: c.manufacturer,
    scale: c.scale,
    motor: c.motor || null,
    esc: c.esc || null,
    latest: c.latest,
    latestDate: c.latest_date,
    files: c.files,
    downloadsUrl: c.downloads_url,
    transponders: c.transponders ?? [],
    photoV: c.photo_v === null ? null : Number(c.photo_v),
  }));

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8">
      <GarageCards
        cars={list}
        chassis={chassis}
        motors={parts
          .filter((p) => p.category === "motors")
          .map(({ id, label }) => ({ id, label }))}
        escs={parts
          .filter((p) => p.category === "escs")
          .map(({ id, label }) => ({ id, label }))}
        bodies={pickOptions("bodies", [], bodies)}
        allTx={allTx.map((t) => ({
          number: t.number,
          alias: t.class_label,
          carId: t.garage_car_id,
          carName: list.find((c) => c.id === t.garage_car_id)?.name ?? null,
        }))}
        startAdding={add !== undefined}
      />
    </main>
  );
}
