import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { NavBar } from "@/components/NavBar";
import { currentPrefs, currentUser, previewing } from "@/lib/currentUser";
import { PreviewToggle } from "@/components/PreviewToggle";
import { themeVars } from "@/lib/theme";
import type { CSSProperties } from "react";

const sans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "RC Setup Sheets",
  description: "Base and race-day setups for your RC cars",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Signed-out pages (login) render without the user
  const me = await currentUser().catch(() => null);
  // An admin previewing the app as the demo racer: who they really are, for the way back
  const real = me ? await previewing().catch(() => null) : null;
  // Your Display setting: background and accent, applied before anything paints
  const prefs = await currentPrefs();
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable}`}
      data-theme={prefs.theme}
      style={themeVars(prefs) as CSSProperties}
    >
      <body className="bg-surface-0 font-sans">
        {real && (
          <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-orange-500 px-4 py-2 text-center text-sm font-medium text-black">
            <span>Previewing as Demo Racer: you see what a regular racer sees.</span>
            <PreviewToggle on={false} className="rounded bg-black px-3 py-1 text-xs font-semibold text-orange-300 hover:bg-black/80">
              Back to {real.name ?? real.email}
            </PreviewToggle>
          </div>
        )}
        {me && <NavBar name={me.name ?? me.email} image={me.image} />}
        {children}
      </body>
    </html>
  );
}
