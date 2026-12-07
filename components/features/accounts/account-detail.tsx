"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import {useDateLabels} from "@/lib/shell/display-context";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useId, useRef, useState } from "react";
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Archive, ArchiveRestore, ReceiptText, ChartNoAxesCombined } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Toast, useToast } from "@/components/ui/toast";
import { accountActivity, canOrderAccount, accountGroup, accountLabels, assetRoleLabels, isAssetRole, isLiabilityType, isInterestPeriod, liabilityTypeLabels, interestPeriodLabels, chartCoordinates, historyDays, localDay, validAccountPeriod, validBalanceDate, activityInPeriod, type AccountPeriod } from "@/lib/firefly/accounts-model";
import { loadAccount, loadActivity, loadHistory, loadDatedBalance, nextPage, updateAccount } from "@/lib/firefly/accounts-api";
import type { Account } from "@/lib/firefly/mappers";
import { WindowedList } from "./windowed-list";
import { AccountFormSheet } from "./account-form";
import { AccountOrder } from "./account-order";
import { LiabilityMovementSheet } from "./liability-movement";
import { AccountIcon, AccountValue, ErrorCard, ListSkeleton, More } from "./shared";

const ReconciliationPreview = dynamic(() => import("./reconciliation-preview"), { ssr: false, loading: () => <p role="status" className="text-sm text-muted-foreground">Loading reconciliation…</p> });

function DatedBalance({ account, demo }: { account: Account; demo: boolean }) {
  const {dateLabel} = useDateLabels();
  const today = demo ? "2026-11-27" : localDay();
  const [draft, setDraft] = useState(today);
  const [date, setDate] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const fieldId = useId();
  const query = useQuery({ queryKey: ["accounts", account.id, "dated-balance", date, account.currency.code],
    enabled: date !== undefined, queryFn: ({ signal }) => loadDatedBalance(account, date!, signal) });
  return <section aria-label="Historical balance" className="ledgerly-account-inset min-w-0 space-y-3 rounded-lg border border-border p-3">
    <div><h3 className="font-medium">Balance as of date</h3><p className="mt-1 text-sm text-muted-foreground">End-of-day balance reported by Firefly III, in the account currency. This does not change the current balance above or the transaction filter.</p></div>
    <form noValidate className="space-y-2" onSubmit={e => { e.preventDefault(); if (!validBalanceDate(draft, today)) { setInvalid(true); return; } setInvalid(false); setDate(draft); }}>
      <label className="block text-sm font-medium" htmlFor={fieldId}>Balance date</label>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row"><Input className="min-w-0 flex-none sm:flex-1" id={fieldId} type="date" max={today} value={draft} onChange={e => setDraft(e.target.value)}/><Button type="submit" variant="outline">View balance</Button></div>
      {invalid && <p role="alert" className="text-sm text-destructive">Choose a valid date on or before today.</p>}
    </form>
    {date && <div className="space-y-1 rounded-md bg-muted/50 p-3"><p className="text-xs text-muted-foreground">As of {dateLabel(date)} · End of day</p>
      {query.isPending ? <Skeleton className="h-8 w-32 max-w-full"/> : query.isError ? <ErrorCard error={query.error} retry={() => query.refetch()}/> : <div aria-live="polite"><AccountValue value={query.data ?? null} currency={account.currency} size="large"/>{query.data === null && <p className="text-xs text-muted-foreground">A matching dated balance was not reported.</p>}</div>}
    </div>}
  </section>;
}
function History({ account, demo }: { account: Account; demo: boolean }) {
  const {dateLabel,shortDateLabel}=useDateLabels();
  const days = historyDays(demo ? "2026-11-27" : localDay());
  const query = useQuery({ queryKey: ["accounts", account.id, "history", days, account.currency.code], queryFn: ({ signal }) => loadHistory(account, days, signal) });
  const points = chartCoordinates(query.data ?? []);
  return <Card className="ledgerly-account-panel min-w-0 space-y-3 p-4 sm:p-4"><div><h2 className="text-lg font-semibold tracking-tight">Balance history</h2><p className="mt-1 text-sm text-muted-foreground">Weekly snapshots · {dateLabel(days[0])} – {dateLabel(days[days.length - 1])} · {account.currency.code ?? "Original currency"}</p></div>
    <DatedBalance account={account} demo={demo}/>
    {query.isPending ? <Skeleton className="h-56 w-full" /> : query.isError ? <ErrorCard error={query.error} retry={() => query.refetch()} /> : points.length < 2 ? <EmptyState icon={ChartNoAxesCombined} title="Not enough balance history" description="There is not enough balance history to draw this chart." /> : <>
      <div className="h-56 w-full min-w-0" aria-hidden="true"><ResponsiveContainer width="100%" height="100%"><LineChart accessibilityLayer={false} data={points} margin={{ top: 16, right: 14, bottom: 4, left: 14 }}><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/><XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickFormatter={shortDateLabel} tickLine={false} axisLine={false} minTickGap={16}/><YAxis hide domain={[0, 1000]}/><Tooltip content={({ active, label }) => { const p = points.find(item => item.date === label); return active && p ? <div className="rounded-lg border border-border bg-card p-3 shadow-card"><p className="mb-1 text-xs text-muted-foreground">{dateLabel(p.date)}</p><AccountValue value={p.value} currency={account.currency} /></div> : null; }} cursor={{ stroke: "var(--border)" }}/><Line type="linear" dataKey="coordinate" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--primary)" }} activeDot={{ r: 5 }} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
      <div className="ledgerly-account-chart-range grid grid-cols-2 items-start gap-3 rounded-lg bg-muted/50 p-3"><div><p className="text-xs text-muted-foreground">{dateLabel(points[0].date)}</p><AccountValue value={points[0].value} currency={account.currency} /></div><div className="text-right"><p className="text-xs text-muted-foreground">{dateLabel(points[points.length - 1].date)}</p><AccountValue value={points[points.length - 1].value} currency={account.currency} /></div></div>
      <details className="ledgerly-account-exact text-sm"><summary className="cursor-pointer rounded-md py-2 text-muted-foreground focus-visible:outline-ring">View exact chart values</summary><dl className="mt-3 divide-y divide-border">{points.map(p => <div key={p.date} className="flex min-w-0 flex-wrap justify-between gap-2 py-2"><dt>{dateLabel(p.date)}</dt><dd><AccountValue value={p.value} currency={account.currency}/></dd></div>)}</dl></details>
    </>}
    <p className="text-xs text-muted-foreground">Each point shows your balance on that date.</p>
  </Card>;
}
function Activity({ account }: { account: Account }) {
  const {dateLabel}=useDateLabels();
  const [draft, setDraft] = useState<AccountPeriod>({ start: "", end: "" });
  const [period, setPeriod] = useState<AccountPeriod>();
  const [periodError, setPeriodError] = useState(false);
  const dateId = useId();
  const query = useInfiniteQuery({ queryKey: ["accounts", account.id, "transactions", period ?? null], queryFn: ({ signal, pageParam }) => loadActivity(account.id, pageParam, signal, period), initialPageParam: 1, getNextPageParam: nextPage });
  const rows = activityInPeriod(accountActivity(query.data?.pages.flatMap(p => p.items) ?? [], account.id, account.currency), period);

  return <Card className="ledgerly-account-panel min-w-0 space-y-3 p-4 sm:p-4"><div className="flex items-center justify-between gap-2"><div><h2 className="text-lg font-semibold tracking-tight">Transactions</h2><p className="mt-1 text-sm text-muted-foreground">Activity linked to this account.</p></div></div>
    <form noValidate className="ledgerly-account-inset space-y-3 rounded-lg border border-border p-3" onSubmit={e => { e.preventDefault(); if (!validAccountPeriod(draft)) { setPeriodError(true); return; } setPeriodError(false); setPeriod({ ...draft }); }}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2"><div className="min-w-0 space-y-1"><label className="text-sm font-medium" htmlFor={`${dateId}-start`}>From date</label><Input id={`${dateId}-start`} type="date" value={draft.start} onChange={e => setDraft(v => ({ ...v, start: e.target.value }))}/></div><div className="min-w-0 space-y-1"><label className="text-sm font-medium" htmlFor={`${dateId}-end`}>To date</label><Input id={`${dateId}-end`} type="date" value={draft.end} onChange={e => setDraft(v => ({ ...v, end: e.target.value }))}/></div></div>
      <div className="flex flex-wrap items-center gap-2"><Button type="submit" variant="outline">Apply period</Button><Button type="button" variant="ghost" onClick={() => { setDraft({ start: "", end: "" }); setPeriod(undefined); setPeriodError(false); }}>All dates</Button></div>
      {periodError && <p role="alert" className="text-sm text-destructive">Choose valid start and end dates, with the start on or before the end.</p>}
      <p role="status" className="text-xs text-muted-foreground">{period ? `${dateLabel(period.start)} – ${dateLabel(period.end)}` : "All dates"} · Transaction dates, inclusive</p>
    </form>
    {query.isPending ? <ListSkeleton /> : query.isError && !query.data ? <ErrorCard error={query.error} retry={() => query.refetch()} /> : <>
      {!rows.length && <EmptyState icon={ReceiptText} title={period ? "No transactions in this period" : "No transactions yet"} description={query.hasNextPage ? "More transactions may be available on the next page." : period ? "Choose another period to view more activity." : "Transactions connected to this account will appear here."} />}
      <WindowedList items={rows} itemKey={row => row.key} label="Account transactions" render={row => <div className="ledgerly-account-activity-row flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5"><div className="min-w-0 flex-[1_1_9rem]"><p className="break-words text-sm font-medium">{row.description}</p><p className="mt-1 break-words text-xs text-muted-foreground">{dateLabel(row.date)}{row.other ? ` · ${row.other}` : ""}{row.category ? ` · ${row.category}` : ""}{row.status ? ` · ${row.status}` : ""}{row.reconciled ? " · Reconciled" : ""}</p></div><AccountValue value={row.value} currency={row.currency}/></div>} />
      {query.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">Could not load the next page.</p>}
      <More hasMore={query.hasNextPage} loading={query.isFetchingNextPage} failed={query.isFetchNextPageError} load={() => { void query.fetchNextPage(); }} />
    </>}
  </Card>;
}
function AccountBody({ account, demo, nativeBase, flagTest, undoTest, batchTest, batchProduction }: { account: Account; demo: boolean; nativeBase: string | null; flagTest: boolean; undoTest: boolean; batchTest: boolean; batchProduction: boolean }) {
  const [showReconciliation, setShowReconciliation] = useState(false);
  const canPreview = account.type === "asset" && account.active === true && !!account.currency.code && /^[A-Z]{3}$/.test(account.currency.code);
  const {dateLabel}=useDateLabels();
  const archive = useRef<HTMLDialogElement>(null);
  const id = useId();
  const cache = useQueryClient();
  const toast = useToast();
  const archived = account.active === false;
  const group = accountGroup(account.type);
  const counterparty = group === "expense" || group === "revenue";
  const mutation = useMutation({ mutationFn: () => updateAccount(account, { active: archived }), onSuccess: async saved => {
    await cache.invalidateQueries(); archive.current?.close(); toast.show({ title: saved.active === false ? "Account archived" : "Account restored", description: saved.name, tone: "success" });
  } });
  return <div className="ledgerly-account-detail mx-auto max-w-6xl space-y-4 sm:space-y-5">
    <Link href="/accounts" className={buttonVariants({ variant: "ghost" })}><ArrowLeft /> All accounts</Link>
    <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><AccountIcon account={account}/><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h1 className="break-words text-[28px] font-semibold tracking-tight sm:text-[40px]">{account.name}</h1>{archived && <Badge>Archived</Badge>}</div><p className="text-sm text-muted-foreground">{group ? accountLabels[group] : account.type} · {account.currency.code ?? "Currency unavailable"}</p></div></div>
      {(canPreview || (!demo && group)) && <div className="flex flex-wrap gap-2">{canPreview && <Button variant="outline" aria-expanded={showReconciliation} aria-controls={showReconciliation ? `${id}-reconciliation` : undefined} onClick={() => setShowReconciliation(open => !open)}>{showReconciliation ? "Close reconciliation" : "Reconcile"}</Button>}{!demo && group && <>{group === "liability" && account.active === true && <LiabilityMovementSheet account={account} onSaved={()=>toast.show({title:"Transaction recorded",tone:"success"})}/>}<AccountFormSheet key={account.id} account={account} onSaved={() => toast.show({ title: "Account updated", tone: "success" })}/><Button variant="outline" onClick={() => { mutation.reset(); archive.current?.showModal(); }}>{archived ? <ArchiveRestore/> : <Archive/>}{archived ? "Restore" : "Archive"}</Button></>}</div>}
    </header>
    <Toast message={toast.message} onDismiss={toast.dismiss}/>
    {demo && <p className="text-sm text-muted-foreground">Demo mode · Read-only</p>}
    {canPreview && showReconciliation && <div id={`${id}-reconciliation`}><ReconciliationPreview key={`${account.id}:${account.currency.code}`} account={account} demo={demo} nativeBase={nativeBase} flagTest={flagTest} undoTest={undoTest} batchTest={batchTest} batchProduction={batchProduction}/></div>}
    <div className="ledgerly-account-overview grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]"><Card className="ledgerly-account-balance min-w-0 space-y-3 p-4 sm:p-4"><p className="text-sm font-medium text-muted-foreground">{counterparty ? "Reported account balance" : "Current balance"}</p><AccountValue value={account.currentBalance} currency={account.currency} size="hero"/>{counterparty && <p className="text-xs text-muted-foreground">{group === "expense" ? "Expense accounts represent payees." : "Revenue accounts represent payers."} This is not money held in your own accounts.</p>}{account.primaryCurrency.code && account.primaryCurrency.code !== account.currency.code && account.primaryCurrentBalance !== null && <p className="text-sm text-muted-foreground">Primary currency: <AccountValue value={account.primaryCurrentBalance} currency={account.primaryCurrency}/></p>}<dl className="ledgerly-account-metadata space-y-2 border-t border-border pt-3"><div className="flex items-center justify-between gap-2"><dt className="text-sm text-muted-foreground">Status</dt><dd><Badge tone={archived ? "neutral" : "success"}>{archived ? "Archived" : account.active === null ? "Unknown" : "Active"}</Badge></dd></div>{account.includeNetWorth !== null && <div className="flex justify-between gap-2 text-sm"><dt className="text-muted-foreground">In net worth</dt><dd>{account.includeNetWorth ? "Yes" : "No"}</dd></div>}{group === "asset" && <>{isAssetRole(account.role) && <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Role</dt><dd>{assetRoleLabels[account.role]}</dd></div>}{account.role === "ccAsset" && account.monthlyPaymentDate && <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Monthly payment date</dt><dd>{dateLabel(account.monthlyPaymentDate.slice(0, 10))}</dd></div>}{account.virtualBalance !== null && <div className="space-y-1"><div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Virtual balance</dt><dd><AccountValue value={account.virtualBalance} currency={account.currency}/></dd></div><p className="text-xs text-muted-foreground">Included in the balance reported by Firefly III.</p></div>}{([ ["Account number", account.accountNumber], ["IBAN", account.iban], ["BIC", account.bic] ] as const).map(([label, value]) => value ? <div key={label} className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">{label}</dt><dd>{label === "BIC" ? value : value.length > 4 ? `•••• ${value.slice(-4)}` : "••••"}</dd></div> : null)}</>}{group === "liability" && <>
      <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Liability type</dt><dd>{isLiabilityType(account.liabilityType) ? liabilityTypeLabels[account.liabilityType] : "Not available"}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Direction</dt><dd>{account.liabilityDirection === "debit" ? "I owe money" : account.liabilityDirection === "credit" ? "Someone owes me" : "Not available"}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">{account.liabilityDirection === "credit" ? "Amount owed to you" : "Debt amount"}</dt><dd><AccountValue value={account.debtAmount} currency={account.currency}/></dd></div>
      <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Interest (informational)</dt><dd>{account.interest === null ? "Not available" : `${account.interest}%${isInterestPeriod(account.interestPeriod) ? ` · ${interestPeriodLabels[account.interestPeriod]}` : ""}`}</dd></div>
      <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Opening balance</dt><dd><AccountValue value={account.openingBalance} currency={account.currency}/></dd></div>
      <div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Opening date</dt><dd>{account.openingBalanceDate ? dateLabel(account.openingBalanceDate.slice(0,10)) : "Not available"}</dd></div>
    </>}{group === "asset" && <><div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Opening balance</dt><dd><AccountValue value={account.openingBalance} currency={account.currency}/></dd></div><div className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-muted-foreground">Opening date</dt><dd>{account.openingBalanceDate ? dateLabel(account.openingBalanceDate.slice(0,10)) : "Not available"}</dd></div></>}{(group === "asset" || group === "liability") && <div className="space-y-1 text-xs text-muted-foreground"><dt className="font-medium">About opening balances</dt><dd>The opening balance is the starting amount recorded on the opening date, not an extra amount to add to the current balance. Firefly III records a nonzero opening balance as a transaction. Earlier dates may show zero or other recorded activity. Opening details are read-only here; review corrections in Firefly III.{group === "liability" && " The sign reflects whether you owe money or someone owes you."}</dd></div>}{account.notes && <div className="space-y-1"><dt className="text-sm text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap break-words text-sm">{account.notes}</dd></div>}</dl>{(canOrderAccount(account) || (account.active === false && (group === "asset" || group === "liability"))) && <AccountOrder account={account} demo={demo}/>}</Card><History account={account} demo={demo}/></div>
    <Activity account={account}/>
    <dialog ref={archive} aria-labelledby={`${id}-title`} onCancel={e => { if (mutation.isPending) e.preventDefault(); }} className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-6 text-foreground shadow-card sm:inset-0 sm:m-auto sm:w-[calc(100%_-_2rem)] sm:max-w-md sm:rounded-xl"><h2 id={`${id}-title`} className="text-xl font-semibold">{archived ? "Restore this account?" : "Archive this account?"}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{archived ? "The account will appear in your active accounts again. Firefly III may change account positions." : "It will move to Archived. Existing transactions will not be deleted. Firefly III may change account positions."}</p>{mutation.isError && <p role="alert" className="mt-3 text-sm text-destructive">{userErrorMessage(mutation.error, "write")}</p>}<div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={mutation.isPending} onClick={() => archive.current?.close()}>Cancel</Button><Button variant={archived ? "default" : "destructive"} disabled={mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Saving…" : archived ? "Restore" : "Archive"}</Button></div></dialog>
  </div>;
}
export function AccountDetail({ id, demo, nativeBase = null, flagTest = false, undoTest = false, batchTest = false, batchProduction = false }: { id: string; demo: boolean; nativeBase?: string | null; flagTest?: boolean; undoTest?: boolean; batchTest?: boolean; batchProduction?: boolean }) {
  const query = useQuery({ queryKey: ["accounts", id], queryFn: ({ signal }) => loadAccount(id, signal) });
  if (query.isPending) return <ListSkeleton/>;
  if (query.isError) return <ErrorCard error={query.error} retry={() => query.refetch()}/>;
  return <AccountBody key={id} account={query.data} demo={demo} nativeBase={nativeBase} flagTest={flagTest} undoTest={undoTest} batchTest={batchTest} batchProduction={batchProduction}/>;
}
