import { PageHeader } from "@/components/PageHeader";
import { TransponderAdmin } from "@/components/admin/TransponderAdmin";
import { listBrands, listTransponders } from "@/lib/racer";
import { carChoices } from "@/lib/garage";

export const dynamic = "force-dynamic";

/** Admin: your transponders and the manufacturer lookup list. */
export default async function TranspondersAdminPage() {
  const [txs, brands, models] = await Promise.all([listTransponders(), listBrands(), carChoices()]);
  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader title="Transponders" eyebrow="Admin · My racing info" back="/admin" />
      <TransponderAdmin
        txs={txs.map((t) => ({ id: t.id, number: t.number, brandId: t.brandId, classLabel: t.classLabel, carId: t.garageCarId, active: t.active }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name, system: b.system, notes: b.notes, builtin: b.builtin }))}
        models={models}
      />
    </main>
  );
}
