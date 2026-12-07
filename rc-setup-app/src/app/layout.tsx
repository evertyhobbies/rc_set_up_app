import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { NavBar } from "@/components/NavBar";
import { currentUser } from "@/lib/currentUser";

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
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="bg-surface-0 font-sans">
        {me && <NavBar name={me.name ?? me.email} image={me.image} />}
        {children}
      </body>
    </html>
  );
}
