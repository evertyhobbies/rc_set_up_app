import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { modelFiles } from "@/db/schema";
import { currentUser, fileAccess } from "@/lib/currentUser";
import { isUuid } from "@/lib/rows";
import { cleanLink } from "@/lib/fileLinks";

export const dynamic = "force-dynamic";
const KINDS = ["manual", "parts_list", "exploded_view", "setup_sheet", "other"];

/** POST /api/files { carModelId, kind, title, filename?, pathname?, contentType?, size?, url? } — record an uploaded file, a link, or both */
export async function POST(req: NextRequest) {
  const b = await req.json();
  if (!isUuid(b.carModelId)) return NextResponse.json({ error: "Bad model" }, { status: 400 });
  const access = await fileAccess(b.carModelId);
  if (!access) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  // A racer's addition to a shared chassis is theirs only until they suggest it for everyone
  const own = access === "submit";
  const me = await currentUser();
  const hasFile = b.pathname != null && b.pathname !== "";
  if (hasFile && (typeof b.pathname !== "string" || !b.pathname.startsWith(`models/${b.carModelId}/`)))
    return NextResponse.json({ error: "Bad file path" }, { status: 400 });
  const url = cleanLink(b.url);
  if (b.url && !url) return NextResponse.json({ error: "That link isn't a web address (http or https)" }, { status: 400 });
  if (!hasFile && !url) return NextResponse.json({ error: "Add a file or a link" }, { status: 400 });
  const [row] = await db
    .insert(modelFiles)
    .values({
      carModelId: b.carModelId,
      kind: KINDS.includes(b.kind) ? b.kind : "other",
      title: String(b.title || b.filename || (url ? new URL(url).hostname : "File")).slice(0, 120),
      filename: hasFile ? String(b.filename || "file").slice(0, 200) : null,
      pathname: hasFile ? b.pathname : null,
      contentType: hasFile ? (b.contentType ?? null) : null,
      size: hasFile && Number.isFinite(b.size) ? b.size : null,
      status: own ? "private" : "approved",
      submittedBy: own ? me.id : null,
      url,
    })
    .returning();
  return NextResponse.json(row, { status: 201 });
}
