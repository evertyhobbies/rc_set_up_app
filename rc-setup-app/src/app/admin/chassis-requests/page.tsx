import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { PageHeader } from "@/components/PageHeader";
import { ChassisRequests, type ChassisRequest, type DocRequest } from "@/components/admin/ChassisRequests";
import { currentUser } from "@/lib/currentUser";
import { rows } from "@/lib/rows";

export const dynamic = "force-dynamic";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Admin: racers' chassis suggested for the shared catalog, and documents suggested for shared chassis. */
export default async function ChassisRequestsPage() {
  const me = await currentUser();
  if (me.role !== "admin") notFound();
  const [chassis, files, shared, docs, lists] = await Promise.all([
    rows<{
      id: string; manufacturer: string; name: string; car_class: string; scale: string | null; downloads_url: string | null;
      racer: string | null; submitted: string; has_sheet: boolean; cars: number;
    }>(sql`
      SELECT m.id, m.manufacturer, m.name, m.car_class, m.scale, m.downloads_url, coalesce(u.name, u.email) AS racer,
             to_char(m.submitted_at, 'Mon DD') AS submitted,
             EXISTS (SELECT 1 FROM setup_templates t WHERE t.car_model_id = m.id AND t.owner_id IS NULL AND (t.sheet_name IS NOT NULL OR t.custom)) AS has_sheet,
             (SELECT count(*)::int FROM garage_cars g WHERE g.chassis_model_id = m.id) AS cars
        FROM car_models m LEFT JOIN users u ON u.id = m.owner_id
       WHERE m.owner_id IS NOT NULL AND m.submitted_at IS NOT NULL
       ORDER BY m.submitted_at`),
    rows<{ id: string; model_id: string; kind: string; title: string; has_file: boolean; url: string | null }>(sql`
      SELECT f.id, f.car_model_id AS model_id, f.kind, f.title, f.pathname IS NOT NULL AS has_file, f.url
        FROM model_files f JOIN car_models m ON m.id = f.car_model_id
       WHERE m.owner_id IS NOT NULL AND m.submitted_at IS NOT NULL
       ORDER BY f.kind, f.title`),
    rows<{ id: string; manufacturer: string; name: string }>(sql`SELECT id, manufacturer, name FROM car_models WHERE owner_id IS NULL`),
    rows<{ id: string; kind: string; title: string; has_file: boolean; url: string | null; chassis: string; racer: string | null; submitted: string }>(sql`
      SELECT f.id, f.kind, f.title, f.pathname IS NOT NULL AS has_file, f.url, m.manufacturer || ' ' || m.name AS chassis,
             coalesce(u.name, u.email) AS racer, to_char(f.created_at, 'Mon DD') AS submitted
        FROM model_files f JOIN car_models m ON m.id = f.car_model_id LEFT JOIN users u ON u.id = f.submitted_by
       WHERE f.status = 'pending' AND m.owner_id IS NULL
       ORDER BY m.manufacturer, m.name, f.kind`),
    rows<{ kind: string; v: string }>(sql`
      SELECT 'manufacturers' AS kind, name AS v FROM manufacturers WHERE owner_id IS NULL
      UNION ALL SELECT 'types', name FROM car_types WHERE owner_id IS NULL
      UNION ALL SELECT 'scales', label FROM scales WHERE owner_id IS NULL`),
  ]);
  const list = (k: string) => lists.filter((l) => l.kind === k).map((l) => l.v).sort((a, b) => a.localeCompare(b));
  const requests: ChassisRequest[] = chassis.map((c) => ({
    id: c.id,
    racer: c.racer ?? "A racer",
    submitted: c.submitted,
    sent: { manufacturer: c.manufacturer, model: c.name, type: c.car_class, scale: c.scale ?? "", downloadsUrl: c.downloads_url ?? "" },
    hasSheet: c.has_sheet,
    cars: c.cars,
    files: files.filter((f) => f.model_id === c.id).map((f) => ({ id: f.id, kind: f.kind, title: f.title, hasFile: f.has_file, url: f.url })),
    lookAlikes: shared
      .filter((s) => squash(s.manufacturer) === squash(c.manufacturer))
      .filter((s) => {
        const a = squash(s.name), b = squash(c.name);
        return a === b || (b.length > 1 && (a.includes(b) || b.includes(a)));
      })
      .map((s) => `${s.manufacturer} ${s.name}`),
  }));
  const docRequests: DocRequest[] = docs.map((d) => ({
    id: d.id, kind: d.kind, title: d.title, hasFile: d.has_file, url: d.url, chassis: d.chassis, racer: d.racer ?? "A racer", submitted: d.submitted,
  }));
  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader
        title="Chassis & document requests"
        eyebrow="Admin"
        back="/admin"
        sub="Racers' own chassis and documents they suggested for everyone. Approve them into the shared catalog, or decline with a note; declined ones stay in the racer's own list."
      />
      <ChassisRequests
        requests={requests}
        docs={docRequests}
        manufacturers={list("manufacturers")}
        types={list("types")}
        scales={list("scales")}
      />
    </main>
  );
}
