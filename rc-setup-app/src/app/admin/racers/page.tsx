import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { PageHeader } from "@/components/PageHeader";
import { RacerAdmin } from "@/components/admin/RacerAdmin";
import { currentUser } from "@/lib/currentUser";
import { rows } from "@/lib/rows";

export const dynamic = "force-dynamic";

/** Admin: who can sign in (invite list) and the racers who have accounts. */
export default async function RacersAdminPage() {
  const me = await currentUser();
  if (me.role !== "admin") notFound();
  const racers = await rows<{ id: string; email: string | null; name: string | null; role: string; created: string; setups: number; transponders: number }>(sql`
    SELECT u.id, u.email, u.name, u.role, to_char(u.created_at, 'YYYY-MM-DD') AS created,
           (SELECT count(*)::int FROM setups s WHERE s.user_id = u.id) AS setups,
           (SELECT count(*)::int FROM transponders t WHERE t.user_id = u.id) AS transponders
      FROM users u ORDER BY u.role = 'admin' DESC, u.created_at`);
  const pending = await rows<{ email: string; note: string | null; created: string }>(sql`
    SELECT i.email, i.note, to_char(i.created_at, 'YYYY-MM-DD') AS created
      FROM invites i
     WHERE NOT EXISTS (SELECT 1 FROM users u WHERE lower(u.email) = i.email)
     ORDER BY i.created_at DESC`);
  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-surface-0 px-5 py-8">
      <PageHeader title="Racers & invites" eyebrow="Admin" back="/admin" />
      <RacerAdmin meId={me.id} racers={racers} pending={pending} />
    </main>
  );
}
