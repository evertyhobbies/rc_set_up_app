"use client";

import { useState, useTransition } from "react";
import { inviteRacer, revokeInvite, setRacerAccess } from "@/app/admin/racers/actions";
import { btnGhost, btnPrimary, input } from "../PageHeader";

type Racer = { id: string; email: string | null; name: string | null; role: string; created: string; setups: number; transponders: number };
type Pending = { email: string; note: string | null; created: string };

const card = "rounded-md border border-line bg-surface-1 p-4";

export function RacerAdmin({ meId, racers, pending }: { meId: string; racers: Racer[]; pending: Pending[] }) {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pendingTx, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: boolean }>, ok?: string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (r.error) setMsg(r.error);
      else if (ok) setMsg(ok);
    });

  return (
    <div className="space-y-4">
      <section className={card}>
        <h2 className="mb-1 text-sm font-medium text-ink-primary">Invite a racer</h2>
        <p className="mb-3 text-xs text-ink-muted">
          Add the email of their Google account. They sign in with Google at the app&apos;s address and start with their own empty setups,
          transponders and dashboard; the model database and lists you keep are shared.
        </p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await inviteRacer(email, note);
              if (r.ok) {
                setEmail("");
                setNote("");
              }
              return r;
            }, "Invited");
          }}
        >
          <input className={`${input} min-w-[14rem] flex-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="racer@gmail.com" aria-label="Email" />
          <input className={`${input} sm:w-48`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" />
          <button type="submit" className={btnPrimary} disabled={pendingTx || !email.includes("@")}>
            Invite
          </button>
        </form>
        {msg && <p className={`mt-2 text-sm ${msg === "Invited" ? "text-accent" : "text-red-300"}`}>{msg}</p>}
      </section>

      {pending.length > 0 && (
        <section className={card}>
          <h2 className="mb-2 text-sm font-medium text-ink-primary">Invited, not signed in yet</h2>
          <ul className="divide-y divide-line text-sm">
            {pending.map((p) => (
              <li key={p.email} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-ink-primary">{p.email}</div>
                  <div className="text-xs text-ink-muted">
                    Invited {p.created}
                    {p.note ? ` · ${p.note}` : ""}
                  </div>
                </div>
                <button className="text-xs text-ink-muted hover:text-red-300" disabled={pendingTx} onClick={() => run(() => revokeInvite(p.email))}>
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={card}>
        <h2 className="mb-2 text-sm font-medium text-ink-primary">Racers</h2>
        <ul className="divide-y divide-line text-sm">
          {racers.map((r) => (
            <li key={r.id} className={`flex items-center justify-between gap-3 py-2 ${r.role === "disabled" ? "opacity-50" : ""}`}>
              <div className="min-w-0">
                <div className="truncate text-ink-primary">
                  {r.name || r.email || "Owner"}
                  {r.role === "admin" && <span className="ml-2 rounded border border-accent/40 px-1 py-0.5 font-mono text-[10px] text-accent">admin</span>}
                  {r.role === "disabled" && <span className="ml-2 rounded border border-line px-1 py-0.5 font-mono text-[10px] text-ink-muted">disabled</span>}
                </div>
                <div className="truncate text-xs text-ink-muted">
                  {r.email ?? "no email yet"} · since {r.created} · {r.setups} setups · {r.transponders} transponders
                </div>
              </div>
              {r.id !== meId && r.role !== "admin" && (
                <button
                  className={`${btnGhost} px-2.5 py-1 text-xs`}
                  disabled={pendingTx}
                  onClick={() => run(() => setRacerAccess(r.id, r.role === "disabled"))}
                >
                  {r.role === "disabled" ? "Turn access on" : "Turn access off"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
