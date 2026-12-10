import { NextResponse, type NextRequest } from "next/server";
import { PREVIEW_COOKIE, demoUser, sessionUser } from "@/lib/currentUser";

export const dynamic = "force-dynamic";

/** POST { on: boolean } — an admin starts or stops previewing the app as the demo racer. */
export async function POST(req: NextRequest) {
  const real = await sessionUser().catch(() => null);
  if (!real || real.role !== "admin") return NextResponse.json({ error: "Only admins can preview" }, { status: 403 });
  const { on } = (await req.json().catch(() => ({}))) as { on?: boolean };
  const res = NextResponse.json({ ok: true });
  if (on) {
    await demoUser(); // make sure the demo racer exists
    res.cookies.set(PREVIEW_COOKIE, "demo", { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 8 });
  } else res.cookies.delete(PREVIEW_COOKIE);
  return res;
}
