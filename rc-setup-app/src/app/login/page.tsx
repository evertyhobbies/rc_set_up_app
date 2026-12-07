import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";

export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  "not-invited": "That Google account isn't on the invite list yet. Ask Tyler to add your email, then try again.",
  unverified: "Google hasn't verified that email address.",
  AccessDenied: "That Google account isn't on the invite list yet.",
  Configuration: "Sign-in isn't set up correctly on the server yet.",
};

/** Sign in with Google. Invite-only: the email must be on the list (or already a racer). */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const to = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const session = await auth();
  if (session?.user && !error) redirect(to);

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-0 px-5">
      <div className="w-full max-w-sm rounded-md border border-line bg-surface-1 p-6">
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">Everty Hobbies</div>
        <h1 className="mb-1 mt-1 text-xl font-medium tracking-tight text-ink-primary">RC Setup Sheets</h1>
        <p className="mb-5 text-sm text-ink-secondary">Setups, race day and practice, in one place. Beta: invite only.</p>
        {error && (
          <p className="mb-4 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm text-warn">
            {MESSAGES[error] ?? "Sign-in didn't work. Try again."}
          </p>
        )}
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: to });
          }}
        >
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-3 rounded-md bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] hover:bg-white/90"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            Sign in with Google
          </button>
        </form>
      </div>
    </main>
  );
}
