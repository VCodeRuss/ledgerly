import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { GeistSans } from "geist/font/sans";
import { readTheme, themeCookie } from "@/lib/shell/preferences";
import { displayCookie, readDisplayPreferences } from "@/lib/shell/display-preferences";
import { DisplayPreferencesProvider } from "@/lib/shell/display-context";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Ledgerly", template: "%s | Ledgerly" }, description: "A personal finance interface for Firefly III." };
export default async function RootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const theme = readTheme(jar.get(themeCookie)?.value);
  const display = readDisplayPreferences(jar.get(displayCookie)?.value);
  return <html lang="en" className={GeistSans.variable} data-theme={theme === "system" ? undefined : theme}><body><DisplayPreferencesProvider value={display}>{children}</DisplayPreferencesProvider></body></html>;
}
