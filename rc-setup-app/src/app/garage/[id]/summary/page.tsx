import { notFound, redirect } from "next/navigation";
import { getGarageCar } from "@/lib/garage";
import { ensureMaster } from "@/lib/modelSetups";

export const dynamic = "force-dynamic";

/** Garage → Summary: straight to the car's master setup on its Summary. */
export default async function CarSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const car = await getGarageCar(id);
  if (!car) notFound();
  const master = await ensureMaster(car.id);
  redirect(`/garage/${car.id}/setups/${master.id}?view=summary`);
}
