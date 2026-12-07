import type { ReactNode } from "react";

/** A settings card with a small uppercase header, like "YOU" or "TIMING & RESULTS". */
export function Section({ title, children, flush }: { title: string; children: ReactNode; flush?: boolean }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface-1">
      <h2 className="border-b border-line px-5 py-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">{title}</h2>
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}
