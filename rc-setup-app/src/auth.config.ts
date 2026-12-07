import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

/**
 * Edge-safe part of the Auth.js setup (no database), shared by the middleware
 * that guards every page and API, and by the full setup in auth.ts.
 */
export default {
  providers: [Google],
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 60 }, // stay signed in ~2 months
  pages: { signIn: "/login", error: "/login" },
  trustHost: true,
} satisfies NextAuthConfig;
