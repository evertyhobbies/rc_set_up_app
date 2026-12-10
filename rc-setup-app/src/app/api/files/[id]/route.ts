import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { get, del } from "@vercel/blob";
import { db } from "@/db";
import { modelFiles } from "@/db/schema";
import { canEditModel, canSeeModel, currentUser } from "@/lib/currentUser";
import { isUuid } from "@/lib/rows";
import { cleanLink } from "@/lib/fileLinks";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
type FileRow = typeof modelFiles.$inferSelect;

/** Who may see a file: anyone who sees the model once approved; a pending one only its submitter and admins. */
async function canSee(file: FileRow) {
  if (!(await canSeeModel(file.carModelId))) return false;
  if (file.status === "approved") return true;
  const me = await currentUser();
  return me.role === "admin" || file.submittedBy === me.id;
}
/** Who may change or remove it: the model's editors, or its submitter while it's still pending. */
async function canChange(file: FileRow) {
  if (await canEditModel(file.carModelId)) return true;
  const me = await currentUser();
  return file.status === "pending" && file.submittedBy === me.id;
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

/** POST { approve: true } — an admin approves a racer's submission so everyone sees it. (Reject = DELETE.) */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const [file] = await db.select().from(modelFiles).where(eq(modelFiles.id, id));
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canEditModel(file.carModelId))) return NextResponse.json({ error: "Only an admin can approve" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { approve?: unknown };
  if (b.approve !== true) return NextResponse.json({ error: "Nothing to do" }, { status: 400 });
  await db.update(modelFiles).set({ status: "approved" }).where(eq(modelFiles.id, id));
  return NextResponse.json({ ok: true });
}
