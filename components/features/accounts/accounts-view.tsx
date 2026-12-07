"use client";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronRight, Wallet } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Toast, useToast } from "@/components/ui/toast";
import { accountLabels, accountStatusMatches, groupAccounts } from "@/lib/firefly/accounts-model";
import { loadAccounts, searchAccounts, nextPage } from "@/lib/firefly/accounts-api";
import { WindowedList } from "./windowed-list";
import { AccountFormSheet } from "./account-form";
import { AccountIcon, AccountValue, ErrorCard, ListSkeleton, More } from "./shared";

export function AccountsView({ demo }: { demo: boolean }) {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);
  // Archived search uses the verified inactive list, so inactive records cannot be omitted by the search endpoint.
  const query = useInfiniteQuery({ queryKey: ["accounts", "list", search, archived], queryFn: ({ pageParam, signal }) => search && !archived ? searchAccounts(search, pageParam, signal) : loadAccounts(pageParam, signal, undefined, !archived), initialPageParam: 1, getNextPageParam: nextPage });
  const toast = useToast();
  const items = query.data?.pages.flatMap(p => p.items) ?? [];
  const groups = groupAccounts(items.filter(a => accountStatusMatches(a, !archived) && (!archived || !search || a.name.toLowerCase().includes(search.toLowerCase()))));
  const create = !demo ? <AccountFormSheet onSaved={a => toast.show({ title: "Account created", description: a.name, tone: "success" })} /> : undefined;
  return <div className="ledgerly-account-register mx-auto max-w-6xl space-y-4 sm:space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">Accounts</h1><p className="mt-1 text-sm leading-6 text-muted-foreground">See your accounts and current balances.</p></div>{create}</header>
    {demo && <p className="text-sm text-muted-foreground">Demo mode · Read-only. Connect to make changes.</p>}
    <Toast message={toast.message} onDismiss={toast.dismiss} />
    <form className="ledgerly-account-controls flex flex-wrap items-end gap-2 rounded-xl border border-border p-3" onSubmit={e => { e.preventDefault(); setSearch(draft.trim()); }}>
      <div className="min-w-0 flex-[1_1_14rem] space-y-1"><label htmlFor="account-search" className="text-sm font-medium">Search accounts</label><Input id="account-search" type="search" value={draft} onChange={e => setDraft(e.target.value)} placeholder="Search by account name" maxLength={255}/></div>
      <Button type="submit" variant="outline">Search</Button>{(draft || search) && <Button type="button" variant="ghost" onClick={() => { setDraft(""); setSearch(""); }}>Clear search</Button>}
    </form>
    {search && <p role="status" className="break-words text-sm text-muted-foreground">Search results for “{search}”</p>}
    <div className="flex items-center justify-between gap-3 border-b border-border" role="group" aria-label="Account status">{[false,true].map(v => <button key={String(v)} type="button" aria-pressed={archived === v} onClick={() => setArchived(v)} className={`min-h-11 border-b-2 px-3 text-sm font-medium ${archived === v ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{v ? "Archived" : "Active"}</button>)}<span className="ml-auto text-xs text-muted-foreground">Balances by currency</span></div>
    {query.isPending ? <ListSkeleton /> : query.isError && !query.data ? <ErrorCard error={query.error} retry={() => query.refetch()} /> : <>
      {!groups.some(g => g.items.length) && <EmptyState icon={Wallet} title={search ? (query.hasNextPage ? "No matching accounts loaded yet" : "No matching accounts") : archived ? "No archived accounts" : "No accounts to display"} description={query.hasNextPage ? "More accounts may be available on the next page." : search ? "Try a different name or account status." : archived ? "Archived accounts will appear here." : "Create an account to get started."} />}
      <div className="ledgerly-account-book min-w-0 rounded-xl border border-border bg-card">{groups.filter(g => g.items.length).map(g => <Card key={g.type} className="ledgerly-account-group min-w-0 rounded-none border-0 p-0 shadow-none sm:p-0"><div className="ledgerly-account-group-heading flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5 sm:px-4"><h2 className="text-base font-semibold tracking-tight">{accountLabels[g.type]}</h2><Badge>{g.items.length} loaded</Badge></div><div className="px-2 sm:px-3"><WindowedList items={g.items} itemKey={a => a.id} label={`${accountLabels[g.type]} accounts`} render={a => <Link href={`/accounts/${encodeURIComponent(a.id)}`} className="ledgerly-account-row grid min-w-0 items-center gap-x-2 gap-y-1 rounded-md px-1 py-2 hover:bg-muted/60 focus-visible:outline-ring sm:gap-x-3 sm:px-2"><AccountIcon account={a} /><div className="ledgerly-account-name min-w-0"><p className="break-words text-sm font-medium">{a.name}</p><p className="mt-0.5 break-words text-xs text-muted-foreground">{a.currency.code ?? "Currency unavailable"}{a.role === "savingAsset" ? " · Savings" : a.role === "cashWalletAsset" ? " · Cash wallet" : a.role === "ccAsset" ? " · Credit card" : ""}</p></div><div className="ledgerly-account-amount min-w-0 text-right"><AccountValue value={a.currentBalance} currency={a.currency} /></div><ChevronRight className="ledgerly-account-chevron size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Link>} /></div></Card>)}</div>
      {query.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">Could not load the next page.</p>}
      <More hasMore={query.hasNextPage} loading={query.isFetchingNextPage} failed={query.isFetchNextPageError} load={() => { void query.fetchNextPage(); }} />
    </>}
  </div>;
}
