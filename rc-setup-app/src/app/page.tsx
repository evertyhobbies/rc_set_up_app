import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import { CalendarIcon, ChartIcon, GarageIcon, TvIcon, WrenchIcon } from "@/components/icons";
import { currentUser } from "@/lib/currentUser";
import { getRacerSettings } from "@/lib/racer";

export const dynamic = "force-dynamic";

type Tile = { href: string; title: string; desc: string; Icon: ComponentType<SVGProps<SVGSVGElement>> };

/** Home: a hello and the main places to go. */
export default async function HomePage() {
  const [me, s] = await Promise.all([currentUser(), getRacerSettings()]);
  const first = (me.name ?? "").split(" ")[0];
  const tiles: Tile[] = [
    {
      href: "/racer",
      title: "Dashboard",
      desc: s.eventName ? `${s.eventName} · heats, countdowns, live timing` : "Heats, countdowns and LiveRC live timing",
      Icon: TvIcon,
    },
    { href: "/models", title: "Setups", desc: "Master setups and saved versions on the setup sheet", Icon: WrenchIcon },
    { href: "/garage", title: "Garage", desc: "Your cars, their transponders and manuals", Icon: GarageIcon },
    { href: "/events", title: "Events", desc: "Your race event and your days at the track", Icon: CalendarIcon },
    { href: "/analysis", title: "Analysis", desc: "Practice pace, consistency and trends", Icon: ChartIcon },
  ];
  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-10">
      <div className="mb-8">
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">RC Setup Sheets</div>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink-primary">{first ? `Hi ${first}` : "Welcome"}</h1>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="flex min-h-36 flex-col justify-between rounded-xl border border-line bg-surface-1 p-5 transition-colors hover:border-accent/40"
          >
            <t.Icon className="text-accent" width={22} height={22} />
            <div>
              <div className="text-base font-medium text-ink-primary">{t.title}</div>
              <div className="mt-1 text-sm text-ink-secondary">{t.desc}</div>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
