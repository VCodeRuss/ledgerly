"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { useEffect, useRef } from "react";
import { Wallet, PiggyBank, CreditCard, ArrowUpRight, ArrowDownLeft, Landmark, Banknote, AlertCircle } from "lucide-react";
import { IconChip } from "@/components/ui/icon-chip";
import { MoneyText } from "@/components/ui/money-text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { accountGroup } from "@/lib/firefly/accounts-model";
import type { Account } from "@/lib/firefly/mappers";

export function AccountIcon({ account }: { account: Account }) {
  const group = accountGroup(account.type);
  const icon = group === "liability" ? Landmark : group === "expense" ? ArrowUpRight : group === "revenue" ? ArrowDownLeft : account.role === "savingAsset" ? PiggyBank : account.role === "ccAsset" ? CreditCard : account.role === "cashWalletAsset" || account.type === "cash" ? Banknote : Wallet;
  return <IconChip icon={icon} tone={group === "liability" ? "warning" : group === "revenue" || account.role === "savingAsset" ? "success" : group === "asset" ? "accent" : "neutral"} />;
}
export function AccountValue({ value, currency, size = "body" }: { value: string | null; currency: Account["currency"]; size?: "body" | "large" | "hero" }) {
  if (value === null) return <span className="text-sm text-muted-foreground">Not available</span>;
  if (!currency.code || !/^[A-Z]{3}$/.test(currency.code) || currency.decimalPlaces === null || currency.decimalPlaces > 20) return <span className="money-text break-all">{value} {currency.code ?? ""}</span>;
  return <MoneyText amount={value} currency={currency.code} decimalPlaces={currency.decimalPlaces} symbol={currency.symbol} size={size} />;
}
export function ErrorCard({ error, retry }: { error: Error; retry: () => void }) {
  return <Card role="alert" className="flex items-start gap-3"><IconChip icon={AlertCircle} tone="destructive" /><div className="min-w-0 flex-1"><h2 className="font-semibold">Unable to load data</h2><p className="mt-1 break-words text-sm text-muted-foreground">{userErrorMessage(error)}</p><Button className="mt-3" variant="outline" onClick={retry}>Try again</Button></div></Card>;
}
export function ListSkeleton() { return <Card role="group" aria-busy="true" aria-label="Loading data" className="space-y-5">{[0,1,2].map(i => <div className="flex items-center gap-3" key={i}><Skeleton className="size-10 shrink-0" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-32 max-w-full" /><Skeleton className="h-3 w-20" /></div><Skeleton className="h-5 w-20" /></div>)}</Card>; }
export function More({ hasMore, loading, failed, load }: { hasMore: boolean; loading: boolean; failed: boolean; load: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasMore || loading || failed || !ref.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) load(); }, { rootMargin: "160px" });
    observer.observe(ref.current); return () => observer.disconnect();
  }, [hasMore, loading, failed, load]);
  return hasMore ? <div ref={ref} className="flex justify-center py-2"><Button variant="outline" disabled={loading} onClick={load}>{loading ? "Loading…" : failed ? "Retry loading more" : "Load more"}</Button></div> : null;
}
