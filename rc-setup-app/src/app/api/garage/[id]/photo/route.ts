import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { carPhotos } from "@/db/schema";
import { getGarageCar } from "@/lib/garage";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const MAX_BYTES = 1.5 * 1024 * 1024;

/** A garage car's photo (yours only). */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!(await getGarageCar(id)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [p] = await db
    .select()
    .from(carPhotos)
    .where(eq(carPhotos.garageCarId, id));
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(Buffer.from(p.image, "base64"), {
    // The card links with ?v=<updated time>, so each photo version can be cached for good
    headers: {
      "Content-Type": p.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

/** Save or replace the photo: a JPEG or WebP data URL already resized by the browser. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!(await getGarageCar(id)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const m =
    typeof b.image === "string"
      ? b.image.match(
          /^data:(image\/(?:jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/,
        )
      : null;
  if (!m)
    return NextResponse.json(
      { error: "Send a JPEG, WebP or PNG image" },
      { status: 400 },
    );
  if (m[2].length * 0.75 > MAX_BYTES)
    return NextResponse.json({ error: "Photo is too large" }, { status: 400 });
  const width = Math.round(Number(b.width)),
    height = Math.round(Number(b.height));
  if (!(width > 0 && height > 0 && width <= 3000 && height <= 3000))
    return NextResponse.json({ error: "Bad size" }, { status: 400 });
  const row = {
    image: m[2],
    contentType: m[1],
    width,
    height,
    updatedAt: new Date(),
  };
  await db
    .insert(carPhotos)
    .values({ garageCarId: id, ...row })
    .onConflictDoUpdate({ target: carPhotos.garageCarId, set: row });
  revalidatePath("/garage");
  return NextResponse.json({ ok: true, v: row.updatedAt.getTime() });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!(await getGarageCar(id)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.delete(carPhotos).where(eq(carPhotos.garageCarId, id));
  revalidatePath("/garage");
  return NextResponse.json({ ok: true });
}
