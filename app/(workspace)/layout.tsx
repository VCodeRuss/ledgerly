import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { credentials } from "@/lib/firefly/session";
import { validateConnection } from "@/lib/firefly/connection";
import { readTheme, sidebarCookie, themeCookie, shortcutsCookie } from "@/lib/shell/preferences";
import { AppShell } from "@/components/features/shell/app-shell";

import { TransactionEditorProvider } from "@/components/features/transactions/transaction-editor";
import { FinancialQueryProvider } from "@/components/features/accounts/query-provider";

export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const demo = process.env.DEMO === "1";
  let connected = false;
  let version: string | undefined;
  let warning = false;
  if (!demo) {
    try {
      const session = await credentials();
      if (session) {
        const info = await validateConnection(session);
        connected = true;
        version = info.version;
        warning = info.warning;
      }
    } catch { /* The connection screen presents the server's error. */ }
    if (!connected) redirect("/?connection=1");
  }
  const jar = await cookies();
  return <FinancialQueryProvider><TransactionEditorProvider demo={demo}><AppShell demo={demo} version={version} warning={warning} initialTheme={readTheme(jar.get(themeCookie)?.value)} initialCollapsed={jar.get(sidebarCookie)?.value === "collapsed"} initialShortcuts={jar.get(shortcutsCookie)?.value !== "off"}>{children}</AppShell></TransactionEditorProvider></FinancialQueryProvider>;
}
