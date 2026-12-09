import { NextResponse, type NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { catalogPartPhotos } from "@/db/schema";
import { currentUser, type CurrentUser } from "@/lib/currentUser";
import { canEditRow } from "@/lib/catalog";
import { rows, isUuid } from "@/lib/rows";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const MAX_BYTES = 1.5 * 1024 * 1024;
const DATA_URL = /^data:(image\/(?:jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/;

/** The part if this racer can see it (everyone's entries plus their own), with whether they can change it. */
async function part(id: string, me: CurrentUser) {
  if (!isUuid(id)) return null;
  const [p] = await rows<{ owner_id: string | null }>(
    sql`SELECT owner_id FROM catalog_parts WHERE id = ${id}`,
  );
  if (!p || (p.owner_id !== null && p.owner_id !== me.id)) return null;
  return { canEdit: canEditRow(me, p.owner_id) };
}

function refresh() {
  revalidatePath("/admin/parts-catalog");
  revalidatePath("/garage", "layout");
  revalidatePath("/cars", "layout");
}

/** A catalog part's reference photo. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!(await part(id, await currentUser())))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [p] = await db
    .select()
    .from(catalogPartPhotos)
    .where(eq(catalogPartPhotos.partId, id));
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(Buffer.from(p.image, "base64"), {
    // Links carry ?v=<updated time>, so each version can be cached for good
    headers: {
      "Content-Type": p.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

/** Save the photo (already cropped and resized by the browser). Admins for everyone's parts; racers for their own. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const p = await part(id, await currentUser());
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!p.canEdit)
    return NextResponse.json(
      { error: "You can't change this part" },
      { status: 403 },
    );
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

  const row = {
    image: m[2],
    contentType: m[1],
    width,
    height,
    updatedAt: new Date(),
  };
  await db
    .insert(catalogPartPhotos)
    .values({ partId: id, ...row })
    .onConflictDoUpdate({ target: catalogPartPhotos.partId, set: row });
  refresh();
  return NextResponse.json({ ok: true, v: row.updatedAt.getTime() });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const p = await part(id, await currentUser());
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!p.canEdit)
    return NextResponse.json(
      { error: "You can't change this part" },
      { status: 403 },
    );
  await db.delete(catalogPartPhotos).where(eq(catalogPartPhotos.partId, id));
  refresh();
  return NextResponse.json({ ok: true });
}
