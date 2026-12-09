import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carModels } from "@/db/schema";
import { isUuid } from "@/lib/rows";
import { canEditModel } from "@/lib/currentUser";
import { templateForModel } from "@/lib/templates";
import { loadCustomAreas } from "@/lib/customSheet";
import { getDrawing } from "@/lib/drawing";
import { ensureMaster } from "@/lib/modelSetups";
import { firstCarOn } from "@/lib/garage";
import { PageHeader, btnPrimary } from "@/components/PageHeader";
import { CustomSheet } from "@/components/CustomSheet";
import { DrawingEditor } from "@/components/DrawingEditor";

export const dynamic = "force-dynamic";

/** Build a custom setup sheet: the drawing, then the settings in each area around it. */
export default async function SheetBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [model] = await db.select().from(carModels).where(eq(carModels.id, id));
  if (!model || !(await canEditModel(model.id))) notFound();
  const template = await templateForModel(model.id);
  if (!template.custom) redirect(`/admin/models/${id}`);
  const carId = await firstCarOn(model.id);
  const [areas, drawing, master] = await Promise.all([loadCustomAreas(template.id), getDrawing(model.id), carId ? ensureMaster(carId) : null]);
  const count = areas.reduce((n, a) => n + a.fields.length, 0);

  return (
    <main className="mx-auto min-h-screen max-w-5xl bg-surface-0 px-5 py-8">
      <PageHeader
        back={`/admin/models/${id}`}
        eyebrow={`${model.manufacturer} ${model.name}`}
        title="Custom setup sheet"
        sub="Laid out the way the Summary shows it. Changes save as you go."
        right={
          <Link href={master ? `/garage/${carId}/setups/${master.id}?view=summary` : `/admin/models/${id}`} className={btnPrimary}>
            {master ? "Done · open master" : "Done"}
          </Link>
        }
      />

      <section className="mb-5 rounded-md border border-line bg-surface-1 p-4">
        <h2 className="mb-3 text-sm font-medium text-ink-primary">
          <span className="mr-1.5 font-mono text-accent">1</span>Drawing
        </h2>
        <DrawingEditor carModelId={model.id} drawing={drawing} />
      </section>

      <section className="rounded-md border border-line bg-surface-1 p-4">
        <h2 className="text-sm font-medium text-ink-primary">
          <span className="mr-1.5 font-mono text-accent">2</span>Settings{" "}
          <span className="font-normal text-ink-muted">· {count}</span>
        </h2>
        <p className="mb-4 mt-1 text-sm text-ink-secondary">
          Click an area on the drawing, then add the settings you want there. Wheel areas hold a value for each wheel.
        </p>
        <CustomSheet mode="build" areas={areas} drawing={drawing} />
      </section>
    </main>
  );
}
