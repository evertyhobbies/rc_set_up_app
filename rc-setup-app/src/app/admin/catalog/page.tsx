import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { CatalogList } from "@/components/admin/CatalogList";
import { CatalogModels } from "@/components/admin/CatalogModels";
import { CatalogParts } from "@/components/admin/CatalogParts";
import { listCatalogParts } from "@/lib/partsCatalog";
import { listCatalog, listModels } from "@/lib/catalog";
import { currentUser } from "@/lib/currentUser";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "scales", label: "Scales" },
  { key: "types", label: "Car types" },
  { key: "manufacturers", label: "Manufacturers" },
  { key: "models", label: "Models" },
  { key: "parts", label: "Parts" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** App setup > Car catalog: the lists the new-car wizard picks from. */
export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; cat?: string }>;
}) {
  const { tab: t, cat } = await searchParams;
  const tab: Tab = TABS.some((x) => x.key === t) ? (t as Tab) : "scales";
  const me = await currentUser();
  const isAdmin = me.role === "admin";
  const [scales, types, manufacturers] = await Promise.all([
    listCatalog("scales", me),
    listCatalog("types", me),
    listCatalog("manufacturers", me),
  ]);
  const models = tab === "models" ? await listModels(me) : [];
  const partsList = await listCatalogParts(me.id);
  const counts: Record<Tab, number> = {
    scales: scales.length,
    types: types.length,
    manufacturers: manufacturers.length,
    models: tab === "models" ? models.length : 0,
    parts: partsList.length,
  };

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-8">
      <PageHeader
        title="Car catalog"
        eyebrow="App setup"
        back="/admin"
        sub="The scales, car types, manufacturers and models (chassis) racers build their garage cars on, and the parts their setups pick from."
      />
      <nav
        className="mb-5 flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface-1 p-1"
        aria-label="Catalog lists"
      >
        {TABS.map((x) => (
          <Link
            key={x.key}
            href={`/admin/catalog?tab=${x.key}`}
            aria-current={tab === x.key ? "page" : undefined}
            className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-center text-sm ${
              tab === x.key
                ? "bg-surface-2 font-medium text-ink-primary"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {x.label}
            {x.key !== "models" && (
              <span className="ml-1.5 text-xs text-ink-muted">
                {counts[x.key]}
              </span>
            )}
          </Link>
        ))}
      </nav>

      {tab === "parts" ? (
        <CatalogParts
          category={cat ?? "shock_oil"}
          isAdmin={isAdmin}
          items={partsList.map((p) => ({
            id: p.id,
            category: p.category,
            brand: p.brand,
            name: p.name,
            details: p.details,
            notes: p.notes ?? "",
            system: p.system,
            canEdit: isAdmin || !p.system,
          }))}
        />
      ) : tab === "models" ? (
        <CatalogModels
          models={models}
          manufacturers={manufacturers.map((m) => m.name)}
          types={types.map((m) => m.name)}
          scales={scales.map((m) => m.name)}
          isAdmin={isAdmin}
        />
      ) : (
        <CatalogList
          kind={tab}
          one={
            tab === "scales"
              ? "scale"
              : tab === "types"
                ? "car type"
                : "manufacturer"
          }
          items={
            tab === "scales" ? scales : tab === "types" ? types : manufacturers
          }
          isAdmin={isAdmin}
          placeholder={
            tab === "scales"
              ? "e.g. 1/10"
              : tab === "types"
                ? "e.g. Touring"
                : "e.g. Xray"
          }
        />
      )}
    </main>
  );
}
