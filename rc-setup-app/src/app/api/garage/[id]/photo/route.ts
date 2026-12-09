import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { carPhotos } from "@/db/schema";
import { getGarageCar } from "@/lib/garage";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const MAX_BYTES = 1.5 * 1024 * 1024;
const MAX_ORIGINAL = 3 * 1024 * 1024;
const DATA_URL = /^data:(image\/(?:jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/;

/** A garage car's photo as the card shows it, or ?original=1 for the full photo it was cropped from (yours only). */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!(await getGarageCar(id)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [p] = await db
    .select()
    .from(carPhotos)
    .where(eq(carPhotos.garageCarId, id));
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Photos saved before cropping existed only have the one image
  const full =
    req.nextUrl.searchParams.get("original") === "1" &&
    !!p.original &&
    !!p.originalType;
  return new Response(Buffer.from(full ? p.original! : p.image, "base64"), {
    // Links carry ?v=<updated time>, so each version can be cached for good
    headers: {
      "Content-Type": full ? p.originalType! : p.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

/**
 * Save the card crop (already cropped and resized by the browser), plus the full photo it came from when a new
 * one was picked. Re-cropping sends only the crop, so the saved full photo stays.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!(await getGarageCar(id)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const m = typeof b.image === "string" ? b.image.match(DATA_URL) : null;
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
  const o = typeof b.original === "string" ? b.original.match(DATA_URL) : null;
  if (o && o[2].length * 0.75 > MAX_ORIGINAL)
    return NextResponse.json({ error: "Photo is too large" }, { status: 400 });

  const row = {
    image: m[2],
    contentType: m[1],
    width,
    height,
    updatedAt: new Date(),
    ...(o ? { original: o[2], originalType: o[1] } : {}),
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
