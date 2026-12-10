import Link from "next/link";

type Tx = { number: string; classLabel: string | null; carLabel: string | null };

/** ALL / one button per transponder (its class, else its car), under the Race / Practice tabs. */
export function CarFilter({ txs, mode, only }: { txs: Tx[]; mode: string; only: string | null }) {
  if (txs.length < 2) return null;
  const opts = [
    { key: null as string | null, label: "All" },
    ...txs.map((t) => ({ key: t.number, label: t.classLabel || t.carLabel?.split(" · ")[0] || t.number })),
  ];
  return (
    <nav className="mb-5 flex flex-wrap gap-2" aria-label="Show cars">
      {opts.map((o) => {
        const on = only === o.key;
        return (
          <Link
            key={o.key ?? "all"}
            href={`/racer?mode=${mode}${o.key ? `&car=${encodeURIComponent(o.key)}` : ""}`}
            aria-current={on ? "true" : undefined}
            scroll={false}
            className={`rounded-full border px-3.5 py-1 text-sm transition-colors ${
              on
                ? "border-accent bg-accent/15 font-medium text-accent"
                : "border-line bg-surface-1 text-ink-secondary hover:border-accent/40 hover:text-ink-primary"
            }`}
          >
            {o.label}
          </Link>
        );
      })}
    </nav>
  );
}
