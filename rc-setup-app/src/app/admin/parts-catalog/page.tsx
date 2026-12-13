import { PageHeader } from "@/components/PageHeader";
import { CatalogParts } from "@/components/admin/CatalogParts";
import { currentUser } from "@/lib/currentUser";
import { listCatalogParts } from "@/lib/partsCatalog";

export const dynamic = "force-dynamic";

/** App setup > Parts catalog: the pre-filled parts every setup picks from, with bulk CSV upload. */
export default async function PartsCatalogPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const { cat } = await searchParams;
  const me = await currentUser();
  const isAdmin = me.role === "admin";
  const parts = await listCatalogParts(me.id);
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-8">
      <PageHeader
        title="Parts catalog"
        eyebrow="App setup"
        back="/admin"
        right={
          isAdmin ? (
            <a href="/admin/part-requests" className="text-sm text-accent hover:underline">
              Part requests
            </a>
          ) : undefined
        }
        sub="The shock oils, springs, diff fluids, tires, sauces, bodies and electronics setups pick from, so racers don't have to type them in."
      />
      <CatalogParts
        category={cat ?? "shock_oil"}
        isAdmin={isAdmin}
        items={parts.map((p) => ({
          id: p.id,
          category: p.category,
          brand: p.brand,
          name: p.name,
          details: p.details,
          notes: p.notes ?? "",
          system: p.system,
          photoV: p.photoV,
          submittedAt: p.submittedAt,
          reviewNote: p.reviewNote,
          canEdit: isAdmin || !p.system,
        }))}
      />
    </main>
  );
}
