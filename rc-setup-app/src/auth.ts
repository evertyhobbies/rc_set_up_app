import NextAuth from "next-auth";
import authConfig from "./auth.config";
import { racerFor } from "./lib/racerFor";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  callbacks: {
    async signIn({ profile }) {
      const email = profile?.email;
      if (!email || profile?.email_verified === false) return "/login?error=unverified";
      const racer = await racerFor(email, profile?.name, typeof profile?.picture === "string" ? profile.picture : null);
      return racer ? true : "/login?error=not-invited";
    },
    async jwt({ token, profile }) {
      // On sign-in, remember which racer this is
      if (profile?.email) {
        const racer = await racerFor(profile.email, profile.name, typeof profile.picture === "string" ? profile.picture : null);
        if (racer) token.uid = racer.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid && session.user) (session.user as { id?: string }).id = String(token.uid);
      return session;
    },
  },
});
