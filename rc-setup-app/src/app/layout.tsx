import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { NavBar } from "@/components/NavBar";
import { currentUser } from "@/lib/currentUser";
import { accentVars, normalizePrefs } from "@/lib/theme";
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
  // Your Display setting: background and accent, applied before anything paints
  const prefs = normalizePrefs(me?.prefs);
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable}`}
      data-theme={prefs.theme}
      style={accentVars(prefs) as CSSProperties}
    >
      <body className="bg-surface-0 font-sans">
        {me && <NavBar name={me.name ?? me.email} image={me.image} />}
        {children}
      </body>
    </html>
  );
}
