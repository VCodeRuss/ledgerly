"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import {useDateLabels} from "@/lib/shell/display-context";
import Link from "next/link";
import { useId, useRef } from "react";
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Archive, ArchiveRestore, ReceiptText, ChartNoAxesCombined } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Toast, useToast } from "@/components/ui/toast";
import { accountActivity, accountGroup, accountLabels, chartCoordinates, historyDays, localDay } from "@/lib/firefly/accounts-model";
import { loadAccount, loadActivity, loadHistory, nextPage, updateAccount } from "@/lib/firefly/accounts-api";
import type { Account } from "@/lib/firefly/mappers";
import { WindowedList } from "./windowed-list";
import { AccountFormSheet } from "./account-form";
import { AccountIcon, AccountValue, ErrorCard, ListSkeleton, More } from "./shared";

function History({ account, demo }: { account: Account; demo: boolean }) {
  const {dateLabel,shortDateLabel}=useDateLabels();
  const days = historyDays(demo ? "2026-11-27" : localDay());
  const query = useQuery({ queryKey: ["accounts", account.id, "history", days, account.currency.code], queryFn: ({ signal }) => loadHistory(account, days, signal) });
  const points = chartCoordinates(query.data ?? []);
  return <Card className="min-w-0 space-y-4"><div><h2 className="text-xl font-semibold tracking-tight">Balance history</h2><p className="mt-1 text-sm text-muted-foreground">Weekly snapshots · {dateLabel(days[0])} – {dateLabel(days[days.length - 1])} · {account.currency.code ?? "Original currency"}</p></div>
    {query.isPending ? <Skeleton className="h-56 w-full" /> : query.isError ? <ErrorCard error={query.error} retry={() => query.refetch()} /> : points.length < 2 ? <EmptyState icon={ChartNoAxesCombined} title="Not enough balance history" description="There is not enough balance history to draw this chart." /> : <>
      <div className="h-56 w-full min-w-0" aria-hidden="true"><ResponsiveContainer width="100%" height="100%"><LineChart data={points} margin={{ top: 16, right: 14, bottom: 4, left: 14 }}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/><XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickFormatter={shortDateLabel} tickLine={false} axisLine={false} minTickGap={16}/><YAxis hide domain={[0, 1000]}/><Tooltip content={({ active, label }) => { const p = points.find(item => item.date === label); return active && p ? <div className="rounded-lg border border-border bg-card p-3 shadow-card"><p className="mb-1 text-xs text-muted-foreground">{dateLabel(p.date)}</p><AccountValue value={p.value} currency={account.currency} /></div> : null; }} cursor={{ stroke: "var(--border)" }}/><Line type="linear" dataKey="coordinate" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--primary)" }} activeDot={{ r: 5 }} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-3"><div><p className="text-xs text-muted-foreground">{dateLabel(points[0].date)}</p><AccountValue value={points[0].value} currency={account.currency} /></div><div className="text-right"><p className="text-xs text-muted-foreground">{dateLabel(points[points.length - 1].date)}</p><AccountValue value={points[points.length - 1].value} currency={account.currency} /></div></div>
      <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">View exact chart values</summary><dl className="mt-3 divide-y divide-border">{points.map(p => <div key={p.date} className="flex flex-wrap justify-between gap-3 py-2"><dt>{dateLabel(p.date)}</dt><dd><AccountValue value={p.value} currency={account.currency}/></dd></div>)}</dl></details>
    </>}
    <p className="text-xs text-muted-foreground">Each point shows your balance on that date.</p>
  </Card>;
}
function Activity({ account }: { account: Account }) {
  const {dateLabel}=useDateLabels();
  const query = useInfiniteQuery({ queryKey: ["accounts", account.id, "transactions"], queryFn: ({ signal, pageParam }) => loadActivity(account.id, pageParam, signal), initialPageParam: 1, getNextPageParam: nextPage });
  const rows = accountActivity(query.data?.pages.flatMap(p => p.items) ?? [], account.id, account.currency);

  return <Card className="space-y-4"><div className="flex items-center justify-between gap-2"><div><h2 className="text-xl font-semibold tracking-tight">Transactions</h2><p className="mt-1 text-sm text-muted-foreground">Activity linked to this account.</p></div></div>
    {query.isPending ? <ListSkeleton /> : query.isError && !query.data ? <ErrorCard error={query.error} retry={() => query.refetch()} /> : <>
      {!rows.length && <EmptyState icon={ReceiptText} title="No transactions yet" description="Transactions connected to this account will appear here." />}
      <WindowedList items={rows} itemKey={row => row.key} label="Account transactions" render={row => <div className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{row.description}</p><p className="mt-1 break-words text-xs text-muted-foreground">{dateLabel(row.date)}{row.other ? ` · ${row.other}` : ""}{row.category ? ` · ${row.category}` : ""}</p></div><AccountValue value={row.value} currency={row.currency}/></div>} />
      {query.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">Could not load the next page.</p>}
      <More hasMore={query.hasNextPage} loading={query.isFetchingNextPage} failed={query.isFetchNextPageError} load={() => { void query.fetchNextPage(); }} />
    </>}
  </Card>;
}
function AccountBody({ account, demo }: { account: Account; demo: boolean }) {
  const archive = useRef<HTMLDialogElement>(null);
  const id = useId();
  const cache = useQueryClient();
  const toast = useToast();
  const archived = account.active === false;
  const group = accountGroup(account.type);
  const mutation = useMutation({ mutationFn: () => updateAccount(account, { active: archived }), onSuccess: async saved => {
    await cache.invalidateQueries(); archive.current?.close(); toast.show({ title: saved.active === false ? "Account archived" : "Account restored", description: saved.name, tone: "success" });
  } });
  return <div className="mx-auto max-w-6xl space-y-6">
    <Link href="/accounts" className={buttonVariants({ variant: "ghost" })}><ArrowLeft /> All accounts</Link>
    <header className="flex flex-wrap items-center justify-between gap-4"><div className="flex min-w-0 items-center gap-3"><AccountIcon account={account}/><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h1 className="break-words text-[28px] font-semibold tracking-tight sm:text-[40px]">{account.name}</h1>{archived && <Badge>Archived</Badge>}</div><p className="text-sm text-muted-foreground">{group ? accountLabels[group] : account.type} · {account.currency.code ?? "Currency unavailable"}</p></div></div>
      {!demo && group && <div className="flex flex-wrap gap-2"><AccountFormSheet key={`${account.id}-${account.name}-${account.notes}-${account.active}-${account.includeNetWorth}`} account={account} onSaved={() => toast.show({ title: "Account updated", tone: "success" })}/><Button variant="outline" onClick={() => { mutation.reset(); archive.current?.showModal(); }}>{archived ? <ArchiveRestore/> : <Archive/>}{archived ? "Restore" : "Archive"}</Button></div>}
    </header>
    <Toast message={toast.message} onDismiss={toast.dismiss}/>
    {demo && <p className="text-sm text-muted-foreground">Demo mode · Read-only</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"><Card className="space-y-4"><p className="text-sm text-muted-foreground">Current balance</p><AccountValue value={account.currentBalance} currency={account.currency} size="hero"/>{account.primaryCurrency.code && account.primaryCurrency.code !== account.currency.code && account.primaryCurrentBalance !== null && <p className="text-sm text-muted-foreground">Primary currency: <AccountValue value={account.primaryCurrentBalance} currency={account.primaryCurrency}/></p>}<dl className="space-y-3 border-t border-border pt-4"><div className="flex items-center justify-between gap-2"><dt className="text-sm text-muted-foreground">Status</dt><dd><Badge tone={archived ? "neutral" : "success"}>{archived ? "Archived" : account.active === null ? "Unknown" : "Active"}</Badge></dd></div>{account.includeNetWorth !== null && <div className="flex justify-between gap-2 text-sm"><dt className="text-muted-foreground">In net worth</dt><dd>{account.includeNetWorth ? "Yes" : "No"}</dd></div>}{account.notes && <div className="space-y-1"><dt className="text-sm text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap break-words text-sm">{account.notes}</dd></div>}</dl></Card><History account={account} demo={demo}/></div>
    <Activity account={account}/>
    <dialog ref={archive} aria-labelledby={`${id}-title`} onCancel={e => { if (mutation.isPending) e.preventDefault(); }} className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-6 text-foreground shadow-card sm:inset-0 sm:m-auto sm:w-[calc(100%_-_2rem)] sm:max-w-md sm:rounded-xl"><h2 id={`${id}-title`} className="text-xl font-semibold">{archived ? "Restore this account?" : "Archive this account?"}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{archived ? "The account will appear in your active accounts again." : "It will move to Archived. Existing transactions will not be deleted."}</p>{mutation.isError && <p role="alert" className="mt-3 text-sm text-destructive">{userErrorMessage(mutation.error, "write")}</p>}<div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={mutation.isPending} onClick={() => archive.current?.close()}>Cancel</Button><Button variant={archived ? "default" : "destructive"} disabled={mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Saving…" : archived ? "Restore" : "Archive"}</Button></div></dialog>
  </div>;
}
export function AccountDetail({ id, demo }: { id: string; demo: boolean }) {
  const query = useQuery({ queryKey: ["accounts", id], queryFn: ({ signal }) => loadAccount(id, signal) });
  if (query.isPending) return <ListSkeleton/>;
  if (query.isError) return <ErrorCard error={query.error} retry={() => query.refetch()}/>;
  return <AccountBody account={query.data} demo={demo}/>;
}
