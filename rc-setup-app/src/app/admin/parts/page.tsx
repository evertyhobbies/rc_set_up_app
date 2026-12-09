import Link from "next/link";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { parts } from "@/db/schema";
import { PageHeader } from "@/components/PageHeader";
import { PartsManager } from "@/components/admin/PartsManager";
import { currentUserId } from "@/lib/currentUser";
import { PART_KINDS, partKind } from "@/lib/partKinds";
import { listCatalogParts } from "@/lib/partsCatalog";
import { carChoices } from "@/lib/garage";

export const dynamic = "force-dynamic";

/** App setup > My Parts: your motors, speed controllers, tires, tire sauce and bodies. */
export default async function MyPartsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const kind = partKind(tab ?? "") ?? PART_KINDS[0];
  const userId = await currentUserId();
  const [items, models, counts] = await Promise.all([
    db
      .select()
      .from(parts)
      .where(and(eq(parts.userId, userId), eq(parts.category, kind.key)))
      .orderBy(asc(parts.brand), asc(parts.name)),
    carChoices(),
    db
      .select({ category: parts.category, n: sql<number>`count(*) filter (where not ${parts.retired})::int` })
      .from(parts)
      .where(eq(parts.userId, userId))
      .groupBy(parts.category),
  ]);
  const count = new Map(counts.map((c) => [c.category, c.n]));
  const mine = items.map((p) => p.brand).filter((b): b is string => !!b);
  const brands = [...new Set([...mine, ...kind.brands])].sort((a, b) => a.localeCompare(b));

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-8">
      <PageHeader title="My Parts" eyebrow="App setup" back="/admin" sub="Optional: setups already suggest everything in the parts catalog (App setup → Car catalog → Parts). Add parts here to keep count of what you own. Private to you." />
      <nav className="mb-5 flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface-1 p-1" aria-label="Part types">
        {PART_KINDS.map((k) => (
          <Link
            key={k.key}
            href={`/admin/parts?tab=${k.key}`}
            aria-current={k.key === kind.key ? "page" : undefined}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-center text-sm ${
              k.key === kind.key ? "bg-surface-2 font-medium text-ink-primary" : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {k.label}
            <span className="ml-1.5 text-xs text-ink-muted">{count.get(k.key) ?? 0}</span>
          </Link>
        ))}
      </nav>
      <PartsManager
        key={kind.key}
        kind={{ ...kind, fill: undefined }}
        catalog={(await listCatalogParts(userId, kind.key)).map(({ brand, name, details, notes }) => ({ brand, name, details, notes }))}
        items={items.map((p) => ({
          id: p.id,
          brand: p.brand,
          name: p.name,
          details: (p.details ?? {}) as Record<string, string>,
          qty: p.qty,
          carId: p.garageCarId,
          retired: p.retired,
          notes: p.notes,
        }))}
        models={models}
        brands={brands}
      />
    </main>
  );
}
