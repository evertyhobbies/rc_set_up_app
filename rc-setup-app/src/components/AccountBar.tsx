import { signOut } from "@/auth";
import { currentUser } from "@/lib/currentUser";

/** Who's signed in, with a sign-out button (hidden in local dev without login). */
export async function AccountBar() {
  if (!process.env.AUTH_GOOGLE_ID && !process.env.VERCEL) return null;
  const me = await currentUser();
  return (
    <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-4 text-xs text-ink-muted">
      <span className="truncate">
        Signed in as <span className="text-ink-secondary">{me.name || me.email}</span>
        {me.role === "admin" ? " · admin" : ""}
      </span>
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/login" });
        }}
      >
        <button type="submit" className="hover:text-accent">
          Sign out
        </button>
      </form>
    </div>
  );
}
