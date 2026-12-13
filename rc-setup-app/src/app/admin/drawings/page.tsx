import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { DrawingEditor } from "@/components/DrawingEditor";
import { currentUser } from "@/lib/currentUser";
import { listDrawings } from "@/lib/drawing";

export const dynamic = "force-dynamic";

/** Admin: the Summary drawing library. Each chassis picks one on its model page; unpicked ones use their family's. */
export default async function DrawingsPage() {
  const me = await currentUser();
  if (me.role !== "admin") notFound();
  const drawings = await listDrawings();
  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader
        title="Summary drawings"
        eyebrow="Admin"
        back="/admin"
        sub="The car drawings the Summary can use. Pick one per chassis on its model page; a chassis without one uses its family's (X4 '22 uses the X4 '26's)."
      />
      <section className="mb-6 rounded-md border border-dashed border-line p-4">
        <h2 className="mb-3 text-sm font-medium text-ink-primary">Add a drawing</h2>
        <DrawingEditor drawing={null} />
      </section>
      {drawings.length ? (
        <ul className="space-y-4">
          {drawings.map((d) => (
            <li key={d.id} className="rounded-md border border-line bg-surface-1 p-4">
              <DrawingEditor drawing={d} />
              <p className="mt-3 text-xs text-ink-muted">
                {d.usedBy.length ? `Used by ${d.usedBy.join(", ")}` : "Not picked by any chassis yet"}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-secondary">
          No drawings yet. Add one above.
        </p>
      )}
    </main>
  );
}
