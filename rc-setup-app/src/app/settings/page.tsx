import Link from "next/link";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { signOut } from "@/auth";
import { ChevronRight, DatabaseIcon, FileIcon, TagIcon, UsersIcon } from "@/components/icons";
import { TimerSettings } from "@/components/racer/TimerSettings";
import { Section } from "@/components/settings/Section";
import { TimingSettingsCard } from "@/components/settings/TimingSettingsCard";
import { DisplaySettings } from "@/components/settings/DisplaySettings";

import { currentPrefs, currentUser } from "@/lib/currentUser";
import { getRacerSettings, listBrands, listTransponders } from "@/lib/racer";
import { carChoices } from "@/lib/garage";
import { carHistory } from "@/lib/transponderCars";

export const dynamic = "force-dynamic";

/** Your account and preferences: who you are, timing & results, race-day timers, and shortcuts. */
export default async function SettingsPage() {
  const [me, settings, txs, models, brands] = await Promise.all([
    currentUser(),
    getRacerSettings(),
    listTransponders(),
    carChoices(),
    listBrands(),
  ]);
  const history = await carHistory(me.id);
  const brandName = new Map(brands.map((b) => [b.id, b.name]));
  const loginOn = !!process.env.AUTH_GOOGLE_ID || !!process.env.VERCEL;
  const admin = me.role === "admin";

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-8">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight text-ink-primary">Settings</h1>

      <div className="space-y-5">
        <Section title="You" flush>
          <div className="flex items-center gap-4 p-5">
            {me.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.image} alt="" referrerPolicy="no-referrer" className="h-16 w-16 rounded-full border border-line object-cover" />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-full border border-line bg-surface-2 text-xl text-ink-primary">
                {(me.name ?? me.email ?? "?").slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-base font-medium text-ink-primary">{me.name ?? "Your name"}</div>
              <div className="truncate text-sm text-ink-secondary">{me.email ?? "Not signed in with Google"}</div>
              {admin && <div className="mt-1 inline-block rounded border border-accent/40 px-1.5 py-0.5 font-mono text-[10px] text-accent">admin</div>}
            </div>
          </div>
          {loginOn && (
            <div className="border-t border-line px-5 py-4">
              <form
                action={async () => {
                  "use server";
                  await signOut({ redirectTo: "/login" });
                }}
              >
                <button type="submit" className="rounded-lg border border-line px-4 py-2 text-sm text-ink-primary hover:border-accent/40">
                  Sign out
                </button>
              </form>
            </div>
          )}
        </Section>

        <Section title="Display">
          <DisplaySettings initial={await currentPrefs()} />
        </Section>

        <Section title="Timing & results">
          <TimingSettingsCard
            txs={txs.map((t) => ({
              id: t.id,
              number: t.number,
              classLabel: t.classLabel,
              carId: t.garageCarId,
              brand: t.brandId ? (brandName.get(t.brandId) ?? null) : null,
              history: history.get(t.number) ?? [],
            }))}
            models={models}
            defaultBrandId={brands.find((b) => b.name === "MYLAPS")?.id ?? null}
            track={{ name: settings.trackName, event: settings.eventName }}
          />
        </Section>

        <section>
          <h2 className="mb-2 px-1 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">Race-day timers</h2>
          <TimerSettings
            initial={{ turnaroundSec: settings.turnaroundSec, alertMin: settings.alertMin, tireSauceMin: settings.tireSauceMin }}
          />
        </section>

        <Section title="Browse" flush>
          <BrowseRow href="/admin/transponders" Icon={TagIcon} title="Transponders & manufacturers" desc="Every chip you own, its manufacturer and default car." />
          <BrowseRow href="/garage" Icon={FileIcon} title="Manuals & parts lists" desc="Files and manufacturer downloads for your cars." />
          {admin && (
            <>
              <BrowseRow href="/admin" Icon={DatabaseIcon} title="Model database" desc="Setup sheets, summary layouts and files everyone uses." />
              <BrowseRow href="/admin/racers" Icon={UsersIcon} title="Racers & invites" desc="Who can sign in to the beta." />
            </>
          )}
        </Section>
      </div>

      <div className="mt-8 border-t border-line pt-5 text-sm">
        <a href="mailto:tyler@evertyhobbies.com?subject=RC%20Setup%20Sheets" className="text-ink-secondary underline underline-offset-4 hover:text-accent">
          Something wrong? Email Tyler
        </a>
      </div>
    </main>
  );
}

function BrowseRow({
  href,
  Icon,
  title,
  desc,
}: {
  href: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  desc: ReactNode;
}) {
  return (
    <Link href={href} className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-0 hover:bg-surface-2/60">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-ink-secondary">
        <Icon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink-primary">{title}</span>
        <span className="block truncate text-xs text-ink-secondary">{desc}</span>
      </span>
      <ChevronRight className="shrink-0 text-ink-muted" />
    </Link>
  );
}
