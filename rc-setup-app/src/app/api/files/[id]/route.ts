import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { get, del } from "@vercel/blob";
import { db } from "@/db";
import { carModels, modelFiles } from "@/db/schema";
import { canEditModel, canSeeModel, currentUser } from "@/lib/currentUser";
import { isUuid } from "@/lib/rows";
import { cleanLink } from "@/lib/fileLinks";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
type FileRow = typeof modelFiles.$inferSelect;

/** Who may see a file: everyone who sees the chassis once approved; otherwise the racer who added it, and admins
 *  once it's suggested for everyone. */
async function canSee(file: FileRow) {
  const me = await currentUser();
  // An admin reviewing a racer's suggested chassis sees the documents on it
  if (me.role === "admin") {
    const [m] = await db.select({ submittedAt: carModels.submittedAt }).from(carModels).where(eq(carModels.id, file.carModelId));
    if (m?.submittedAt) return true;
  }
  if (!(await canSeeModel(file.carModelId))) return false;
  if (file.status === "approved") return true;
  return file.submittedBy === me.id || (file.status === "pending" && me.role === "admin");
}
/** Who may change or remove it: the chassis's editors (not a racer's private file), or the racer who added it
 *  until it's approved. */
async function canChange(file: FileRow) {
  const me = await currentUser();
  if (file.status !== "approved" && file.submittedBy === me.id) return true;
  return file.status !== "private" && (await canEditModel(file.carModelId));
}

/** Stream a private file from Blob. ?download=1 saves instead of opening inline. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const [file] = await db.select().from(modelFiles).where(eq(modelFiles.id, id));
  if (!file || !(await canSee(file))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // A link-only entry opens its link
  if (!file.pathname) {
    if (file.url) return NextResponse.redirect(file.url, 302);
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const res = await get(file.pathname, { access: "private" });
  if (!res || res.statusCode !== 200 || !res.stream) return NextResponse.json({ error: "File missing from storage" }, { status: 404 });
  const disposition = req.nextUrl.searchParams.get("download") ? "attachment" : "inline";
  return new Response(res.stream, {
    headers: {
      "Content-Type": file.contentType ?? "application/octet-stream",
      "Content-Disposition": `${disposition}; filename="${(file.filename ?? "file").replace(/"/g, "")}"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const [file] = await db.select().from(modelFiles).where(eq(modelFiles.id, id));
  if (!file) return NextResponse.json({ ok: true });
  if (!(await canChange(file))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (file.pathname)
    try {
      await del(file.pathname);
    } catch {
      // already gone from storage; still remove the record
    }
  await db.delete(modelFiles).where(eq(modelFiles.id, id));
  return NextResponse.json({ ok: true });
}

/** PATCH { url } — add, change or clear (empty) a file's link. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const [file] = await db.select().from(modelFiles).where(eq(modelFiles.id, id));
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canChange(file))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { url?: unknown };
  const url = cleanLink(b.url);
  if (b.url && !url) return NextResponse.json({ error: "That link isn't a web address (http or https)" }, { status: 400 });
  if (!url && !file.pathname) return NextResponse.json({ error: "A link-only entry needs its link; remove it instead" }, { status: 400 });
  await db.update(modelFiles).set({ url }).where(eq(modelFiles.id, id));
  return NextResponse.json({ ok: true, url });
}

/**
 * POST — a document's review:
 *   { suggest: true }  the racer who added it asks for it to join everyone's list
 *   { withdraw: true } …and takes that back while it waits
 *   { approve: true }  an admin approves it, so everyone who sees the chassis sees it
 *   { decline: true, note } an admin declines it: it stays the racer's own, with the note
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const [file] = await db.select().from(modelFiles).where(eq(modelFiles.id, id));
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const me = await currentUser();
  const b = (await req.json().catch(() => ({}))) as { approve?: unknown; decline?: unknown; suggest?: unknown; withdraw?: unknown; note?: unknown };
  const set = async (v: Partial<FileRow>) => {
    await db.update(modelFiles).set(v).where(eq(modelFiles.id, id));
    return NextResponse.json({ ok: true });
  };

  if (b.suggest === true || b.withdraw === true) {
    if (file.submittedBy !== me.id) return NextResponse.json({ error: "Only the racer who added it can do that" }, { status: 403 });
    if (b.suggest === true && file.status === "private") return set({ status: "pending", reviewNote: null });
    if (b.withdraw === true && file.status === "pending") return set({ status: "private" });
    return NextResponse.json({ error: "Nothing to do" }, { status: 400 });
  }
  if (b.approve === true || b.decline === true) {
    if (me.role !== "admin" || !(await canEditModel(file.carModelId)))
      return NextResponse.json({ error: "Only an admin can review it" }, { status: 403 });
    if (file.status !== "pending") return NextResponse.json({ error: "It's no longer waiting for review" }, { status: 400 });
    if (b.approve === true) return set({ status: "approved", reviewNote: null });
    const note = String(b.note ?? "").trim().slice(0, 300) || "Not added to everyone's list.";
    return set({ status: "private", reviewNote: note });
  }
  return NextResponse.json({ error: "Nothing to do" }, { status: 400 });
}
