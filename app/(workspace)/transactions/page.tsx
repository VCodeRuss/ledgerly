import { transactionFilterScope } from "@/lib/firefly/session";
import { cookies } from "next/headers";
import { displayCookie, readDisplayPreferences } from "@/lib/shell/display-preferences";
import { TransactionsView } from "@/components/features/transactions/transactions-view";
import { emptyFilters, rangeForPeriod } from "@/lib/firefly/transactions-model";

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; period?: string | string[] }> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const period = typeof params.period === "string" ? params.period : readDisplayPreferences((await cookies()).get(displayCookie)?.value).dashboardRange;
  const initial = { ...emptyFilters, ...rangeForPeriod(period), search: q };
  const demo=process.env.DEMO === "1";
  const scope=demo ? null : await transactionFilterScope();
  return <TransactionsView key={JSON.stringify([initial,scope])} initial={initial} demo={demo} filterScope={scope} />;
}

export const metadata = { title: 'Transactions', description: 'Browse and manage your transactions.' };
