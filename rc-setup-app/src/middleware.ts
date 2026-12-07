import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import authConfig from "./auth.config";

const { auth } = NextAuth(authConfig);

/** Everything needs a signed-in racer except the login page and the sign-in endpoints. */
export default auth((req) => {
  if (!process.env.AUTH_GOOGLE_ID && !process.env.VERCEL) return; // local dev without login configured
  const { pathname } = req.nextUrl;
  // The migrate route guards itself (admin only once the admin's email is on file)
  if (pathname === "/login" || pathname.startsWith("/api/auth") || pathname === "/api/setup/migrate") return;
  if (req.auth) return;
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const url = new URL("/login", req.nextUrl.origin);
  if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
});

export const config = {
  // Skip Next internals and static files (pdf worker, icons…)
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:js|mjs|map|png|jpg|jpeg|svg|webp|ico|txt|webmanifest)$).*)"],
};
