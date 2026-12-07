"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import { CalendarIcon, ChartIcon, GarageIcon, GearIcon, HomeIcon, ToolboxIcon, TvIcon, WrenchIcon } from "./icons";

type Tab = { href: string; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; match: (p: string) => boolean };

const TABS: Tab[] = [
  { href: "/", label: "Home", Icon: HomeIcon, match: (p) => p === "/" },
  { href: "/racer", label: "Dashboard", Icon: TvIcon, match: (p) => p.startsWith("/racer") },
  { href: "/models", label: "Setups", Icon: WrenchIcon, match: (p) => p.startsWith("/models") || p.startsWith("/cars") || p.startsWith("/templates") },
  { href: "/garage", label: "Garage", Icon: GarageIcon, match: (p) => p.startsWith("/garage") || p.startsWith("/files") },
  { href: "/events", label: "Events", Icon: CalendarIcon, match: (p) => p.startsWith("/events") },
  { href: "/analysis", label: "Analysis", Icon: ChartIcon, match: (p) => p.startsWith("/analysis") },
  { href: "/admin", label: "App Setup", Icon: ToolboxIcon, match: (p) => p.startsWith("/admin") },
  { href: "/settings", label: "Settings", Icon: GearIcon, match: (p) => p.startsWith("/settings") },
];

/**
 * Top navigation across the app: labels on tablet/desktop, icons on phones
 * (the current tab keeps its label). Hidden on the login page.
 */
export function NavBar({ name, image }: { name: string | null; image: string | null }) {
  const path = usePathname() ?? "/";
  if (path.startsWith("/login")) return null;
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface-0/90 backdrop-blur">
      <nav className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-5" aria-label="Main">
        <Link href="/" className="mr-1 shrink-0 font-mono text-lg font-semibold tracking-tight text-accent" aria-label="RC Setup Sheets home">
          RC<span className="text-ink-primary">S</span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {TABS.map((t) => {
            const on = t.match(path);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                title={t.label}
                className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-2 text-sm transition-colors ${
                  on ? "bg-surface-2 text-ink-primary" : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <t.Icon className={on ? "text-accent" : ""} />
                <span className={on ? "" : "hidden lg:inline"}>{t.label}</span>
              </Link>
            );
          })}
        </div>
        <Link href="/settings" className="shrink-0" aria-label="Your settings" title={name ?? "Settings"}>
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full border border-line object-cover" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-2 text-xs font-medium text-ink-primary">
              {(name ?? "?").slice(0, 1).toUpperCase()}
            </span>
          )}
        </Link>
      </nav>
    </header>
  );
}
