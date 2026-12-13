import { sql } from "drizzle-orm";
import { listBrands } from "@/lib/racer";
import { brandAndNameSql } from "@/lib/partLabelSql";
import { rows } from "@/lib/rows";
import { currentUserId } from "@/lib/currentUser";
import { listCatalogParts } from "@/lib/partsCatalog";
import { catalogChoice } from "@/lib/catalogPicks";
import { GarageCards, type CardCar } from "@/components/GarageCards";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  name: string;
  car_class: string | null;
  body: string | null;
  notes: string | null;
  chassis_model_id: string;
  motor_id: string | null;
  esc_id: string | null;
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
  docs: { id: string; kind: string }[] | null;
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
  const [cars, chassis, catalog, allTx, txBrands] = await Promise.all([
    rows<Row>(sql`
      SELECT g.id, g.name, g.car_class, g.body, g.notes, g.chassis_model_id, g.motor_catalog_id AS motor_id, g.esc_catalog_id AS esc_id,
             m.manufacturer, m.name AS model, m.scale, m.downloads_url,
             ${brandAndNameSql("pm")} AS motor, ${brandAndNameSql("pe")} AS esc,
             (SELECT count(*)::int FROM setups s WHERE s.garage_car_id = g.id AND s.version_no IS NOT NULL) AS versions,
             (SELECT 'v' || s.version_no || ' · ' || s.name FROM setups s
               WHERE s.garage_car_id = g.id AND s.version_no IS NOT NULL ORDER BY s.version_no DESC LIMIT 1) AS latest,
             (SELECT to_char(s.event_date, 'Mon DD, YYYY') FROM setups s
               WHERE s.garage_car_id = g.id AND s.version_no IS NOT NULL ORDER BY s.version_no DESC LIMIT 1) AS latest_date,
             (SELECT count(*)::int FROM model_files f WHERE f.car_model_id = m.id
                 AND (f.status = 'approved' OR f.submitted_by = ${userId})) AS files,
             -- The newest manual, parts list, exploded view and blank setup sheet you can see, for the card's direct links
             (SELECT json_agg(json_build_object('id', d.id, 'kind', d.kind) ORDER BY d.o)
                FROM (SELECT DISTINCT ON (f.kind) f.id, f.kind,
                             array_position(ARRAY['manual','parts_list','exploded_view','setup_sheet'], f.kind) AS o
                        FROM model_files f
                       WHERE f.car_model_id = m.id AND f.kind IN ('manual','parts_list','exploded_view','setup_sheet')
                         AND (f.status = 'approved' OR f.submitted_by = ${userId})
                       ORDER BY f.kind, f.created_at DESC) d) AS docs,
             (SELECT (extract(epoch FROM p.updated_at) * 1000)::bigint FROM car_photos p WHERE p.garage_car_id = g.id) AS photo_v,
             (SELECT json_agg(json_build_object('number', t.number, 'alias', t.class_label) ORDER BY t.sort_order)
                FROM transponders t WHERE t.garage_car_id = g.id AND t.user_id = ${userId}) AS transponders
        FROM garage_cars g
        JOIN car_models m ON m.id = g.chassis_model_id
        LEFT JOIN catalog_parts pm ON pm.id = g.motor_catalog_id
        LEFT JOIN catalog_parts pe ON pe.id = g.esc_catalog_id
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
    listCatalogParts(userId),
    rows<{ number: string; class_label: string | null; garage_car_id: string | null }>(sql`
      SELECT number, class_label, garage_car_id FROM transponders WHERE user_id = ${userId} ORDER BY sort_order`),
    listBrands(),
  ]);

  // Motor, ESC and body pickers: the parts catalog (everyone's entries + the racer's own)
  const choices = (category: string) =>
    catalog
      .filter((p) => p.category === category)
      .map((p) => catalogChoice({ ...p, mine: !p.system }));

  const list: CardCar[] = cars.map((c) => ({
    id: c.id,
    name: c.name,
    carClass: c.car_class ?? "",
    body: c.body ?? "",
    notes: c.notes ?? "",
    chassisModelId: c.chassis_model_id,
    motorId: c.motor_id,
    escId: c.esc_id,
    versions: c.versions,
    chassis: `${c.manufacturer} ${c.model}`,
    manufacturer: c.manufacturer,
    scale: c.scale,
    motor: c.motor || null,
    esc: c.esc || null,
    latest: c.latest,
    latestDate: c.latest_date,
    files: c.files,
    docs: c.docs ?? [],
    downloadsUrl: c.downloads_url,
    transponders: c.transponders ?? [],
    photoV: c.photo_v === null ? null : Number(c.photo_v),
  }));

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8">
      <GarageCards
        cars={list}
        chassis={chassis}
        motors={choices("motors")}
        escs={choices("escs")}
        bodies={choices("bodies")}
        allTx={allTx.map((t) => ({
          number: t.number,
          alias: t.class_label,
          carId: t.garage_car_id,
          carName: list.find((c) => c.id === t.garage_car_id)?.name ?? null,
        }))}
        txBrands={txBrands.map((b) => ({ id: b.id, name: b.name, system: b.system, notes: b.notes, builtin: b.builtin }))}
        startAdding={add !== undefined}
      />
    </main>
  );
}
