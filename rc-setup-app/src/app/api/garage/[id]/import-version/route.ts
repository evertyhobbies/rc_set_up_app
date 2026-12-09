import { NextResponse, type NextRequest } from "next/server";
import { templateForModel } from "@/lib/templates";
import { getGarageCar } from "@/lib/garage";
import { createVersion, writeSheetValues } from "@/lib/modelSetups";

export const dynamic = "force-dynamic";

/**
 * POST /api/garage/:carId/import-version { name, track, eventDate, notes, values: { pdfField: value } }
 * Creates the next version from a filled-in sheet. The master is not touched.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const car = await getGarageCar(id);
    if (!car) return NextResponse.json({ error: "Car not found" }, { status: 404 });
    const b = await req.json();
    const values = b.values && typeof b.values === "object" ? (b.values as Record<string, string>) : {};
    if (!Object.keys(values).length) return NextResponse.json({ error: "No values to import" }, { status: 400 });
    const eventDate = typeof b.eventDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.eventDate) ? b.eventDate : null;

    const template = await templateForModel(car.chassisId);
    const version = await createVersion(car.id, {
      name: String(b.name ?? ""),
      track: b.track ? String(b.track) : null,
      eventDate,
      notes: b.notes ? String(b.notes) : null,
    });
    const written = await writeSheetValues(template.id, version.id, values);
    return NextResponse.json({ id: version.id, versionNo: version.versionNo, written }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
