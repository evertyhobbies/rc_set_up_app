import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { rows } from "@/lib/rows";
import { currentUser } from "@/lib/currentUser";

export const dynamic = "force-dynamic";

/**
 * GET /api/catalog?step=types|manufacturers|scales|models|years&type=&manufacturer=&scale=&model=
 * Choices for each wizard step, filtered by the choices before it.
 * Every option is { id, name }; counts float the relevant ones to the top.
 * A racer sees the system lists plus their own additions (and anything their own models use).
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const me = await currentUser();
  // Models this racer can see: system ones and their own
  const vis = (alias: string) => sql.raw(`(${alias}.owner_id IS NULL OR ${alias}.owner_id = '${me.id}')`);
  const type = p.get("type") ?? "";
  const manufacturer = p.get("manufacturer") ?? "";
  const scale = p.get("scale") ?? "";
  const model = p.get("model") ?? "";

  // A name can appear twice (system + a racer's own copy): show it once
  const uniq = <T extends { id: unknown }>(r: T[]) => r.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);

  try {
    switch (p.get("step")) {
      case "types":
        return NextResponse.json(
          uniq(
            await rows<{ id: string; name: string }>(sql`SELECT name AS id, name FROM car_types t
                           WHERE ${vis("t")} OR EXISTS (SELECT 1 FROM car_models cm WHERE cm.car_class = t.name AND ${vis("cm")})
                           ORDER BY (owner_id IS NOT NULL), sort_order, name`)
          )
        );
      case "manufacturers":
        return NextResponse.json(
          uniq(await rows<{ id: string; name: string }>(sql`
            SELECT m.name AS id, m.name,
                   (SELECT count(DISTINCT cm.model_name)::int FROM car_models cm
                     WHERE cm.manufacturer = m.name AND cm.car_class = ${type} AND ${vis("cm")}) AS count
              FROM manufacturers m
             WHERE ${vis("m")} OR EXISTS (SELECT 1 FROM car_models cm WHERE cm.manufacturer = m.name AND ${vis("cm")})
             ORDER BY count DESC, m.sort_order, m.name`))
        );
      case "scales":
        return NextResponse.json(
          uniq(await rows<{ id: string; name: string }>(sql`
            SELECT s.label AS id, s.label AS name,
                   (SELECT count(DISTINCT cm.model_name)::int FROM car_models cm
                     WHERE cm.scale = s.label AND cm.car_class = ${type} AND cm.manufacturer = ${manufacturer} AND ${vis("cm")}) AS count
              FROM scales s
             WHERE ${vis("s")} OR EXISTS (SELECT 1 FROM car_models cm WHERE cm.scale = s.label AND ${vis("cm")})
             ORDER BY count DESC, s.sort_order, s.label`))
        );
      case "models":
        return NextResponse.json(
          await rows(sql`
            SELECT DISTINCT model_name AS id, model_name AS name FROM car_models cm
             WHERE car_class = ${type} AND manufacturer = ${manufacturer} AND scale = ${scale} AND model_name IS NOT NULL AND ${vis("cm")}
             ORDER BY model_name`)
        );
      case "years":
        return NextResponse.json(
          await rows(sql`
            SELECT cm.id, cm.year::text AS name,
                   EXISTS (SELECT 1 FROM setup_templates t WHERE t.car_model_id = cm.id AND t.sheet_name IS NOT NULL AND t.owner_id IS NULL) AS has_sheet
              FROM car_models cm
             WHERE cm.car_class = ${type} AND cm.manufacturer = ${manufacturer}
               AND cm.scale = ${scale} AND cm.model_name = ${model} AND ${vis("cm")}
             ORDER BY cm.year DESC`)
        );
      default:
        return NextResponse.json({ error: "Unknown step" }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

/**
 * POST /api/catalog { step, name, type?, manufacturer?, scale?, model? } — add a new choice.
 * Adding a model just returns it (a model row needs a year); adding a year creates the car_models row.
 */
export async function POST(req: NextRequest) {
  const b = await req.json();
  const me = await currentUser();
  // The admin's additions join the system lists; a racer's stay private to them
  const owner = me.role === "admin" ? null : me.id;
  const name = String(b.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });

  try {
    switch (b.step) {
      case "types":
        await rows(sql`INSERT INTO car_types (name, owner_id)
                       SELECT ${name}, ${owner}
                        WHERE NOT EXISTS (SELECT 1 FROM car_types WHERE lower(name) = lower(${name}) AND (owner_id IS NULL OR owner_id = ${me.id}))`);
        return NextResponse.json({ id: name, name });
      case "manufacturers":
        await rows(sql`INSERT INTO manufacturers (name, owner_id)
                       SELECT ${name}, ${owner}
                        WHERE NOT EXISTS (SELECT 1 FROM manufacturers WHERE lower(name) = lower(${name}) AND (owner_id IS NULL OR owner_id = ${me.id}))`);
        return NextResponse.json({ id: name, name });
      case "scales":
        await rows(sql`INSERT INTO scales (label, owner_id)
                       SELECT ${name}, ${owner}
                        WHERE NOT EXISTS (SELECT 1 FROM scales WHERE lower(label) = lower(${name}) AND (owner_id IS NULL OR owner_id = ${me.id}))`);
        return NextResponse.json({ id: name, name });
      case "models":
        return NextResponse.json({ id: name, name });
      case "years": {
        const year = Number(name);
        if (!Number.isInteger(year) || year < 1970 || year > 2100)
          return NextResponse.json({ error: "Enter a 4-digit year" }, { status: 400 });
        const { type, manufacturer, scale, model } = b;
        if (!type || !manufacturer || !scale || !model)
          return NextResponse.json({ error: "Pick type, manufacturer, scale and model first" }, { status: 400 });
        const [dupe] = await rows<{ id: string }>(sql`
          SELECT id FROM car_models WHERE manufacturer = ${manufacturer} AND model_name = ${model}
             AND scale = ${scale} AND car_class = ${type} AND year = ${year}
             AND (owner_id IS NULL OR owner_id = ${me.id})`);
        if (dupe) return NextResponse.json({ id: dupe.id, name: String(year) });
        // Carry model constants (e.g. internal_ratio) over from another year of the same model
        const [created] = await rows<{ id: string }>(sql`
          INSERT INTO car_models (manufacturer, name, car_class, constants, model_name, year, scale, owner_id)
          VALUES (${manufacturer}, ${`${model} '${String(year).slice(-2)}`}, ${type},
                  COALESCE((SELECT constants FROM car_models WHERE manufacturer = ${manufacturer} AND model_name = ${model}
                             AND (owner_id IS NULL OR owner_id = ${me.id})
                            ORDER BY year DESC NULLS LAST LIMIT 1), '{}'::jsonb),
                  ${model}, ${year}, ${scale}, ${owner})
          RETURNING id`);
        return NextResponse.json({ id: created.id, name: String(year) });
      }
      default:
        return NextResponse.json({ error: "Unknown step" }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
