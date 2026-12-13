import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { PageHeader } from "@/components/PageHeader";
import { PartRequests, type PartRequest } from "@/components/admin/PartRequests";
import { currentUser } from "@/lib/currentUser";
import { partKind } from "@/lib/partKinds";
import { canonicalBrand, likelyDuplicates, tidyName } from "@/lib/partNames";
import { rows } from "@/lib/rows";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  category: string;
  brand: string;
  name: string;
  details: Record<string, string> | null;
  notes: string | null;
  owner_id: string | null;
  racer: string | null;
  submitted: string | null;
};

/** Admin: parts racers suggested for everyone's list, with a tidied-up version and any look-alikes already there. */
export default async function PartRequestsPage() {
  const me = await currentUser();
  if (me.role !== "admin") notFound();
  const [waiting, everyone] = await Promise.all([
    rows<Row>(sql`
      SELECT c.id, c.category, c.brand, c.name, c.details, c.notes, c.owner_id,
             coalesce(u.name, u.email) AS racer, to_char(c.submitted_at, 'Mon DD') AS submitted
        FROM catalog_parts c LEFT JOIN users u ON u.id = c.owner_id
       WHERE c.owner_id IS NOT NULL AND c.submitted_at IS NOT NULL
       ORDER BY c.submitted_at`),
    rows<Row>(sql`
      SELECT id, category, brand, name, details, notes, owner_id, null AS racer, null AS submitted
        FROM catalog_parts WHERE owner_id IS NULL`),
  ]);
  const all = everyone.map((e) => ({ ...e, details: e.details ?? {} }));
  const requests: PartRequest[] = waiting.map((w) => {
    const p = { ...w, details: w.details ?? {} };
    const brands = [
      ...new Set([...all.filter((e) => e.category === p.category).map((e) => e.brand).filter(Boolean), ...(partKind(p.category)?.brands ?? [])]),
    ].sort((a, b) => a.localeCompare(b));
    const b = canonicalBrand(p.brand, brands);
    return {
      id: p.id,
      category: p.category,
      racer: p.racer ?? "A racer",
      submitted: p.submitted ?? "",
      asSent: { brand: p.brand, name: p.name },
      suggested: { brand: b.brand, name: tidyName(p.name, b.brand), details: p.details, notes: p.notes ?? "" },
      newBrand: !!b.brand && !b.known,
      brands,
      lookAlikes: likelyDuplicates(p, all)
        .slice(0, 5)
        .map((d) => ({ id: d.part.id, label: `${d.part.brand} ${d.part.name}`.trim(), partNo: d.part.details.partNo ?? null, why: d.why })),
      // How everyone's list already names this brand's parts, to match the style
      examples: all
        .filter((e) => e.category === p.category && e.brand.toLowerCase() === b.brand.toLowerCase())
        .slice(0, 4)
        .map((e) => e.name),
    };
  });
  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader
        title="Part requests"
        eyebrow="Admin"
        back="/admin"
        sub="Parts racers suggested for everyone's list. Fix the brand and name to match the catalog, then approve, or merge it into a part that's already there."
      />
      <PartRequests requests={requests} />
    </main>
  );
}
