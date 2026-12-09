"use client";
import { ordinaryTransactionType, transactionTypeLabel } from "@/lib/firefly/transaction-status";
import { splitAccountName } from "@/lib/firefly/transaction-display";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { TransferAmounts, OriginalAmount } from "@/components/features/transactions/transfer-amounts";
import {useDateLabels} from "@/lib/shell/display-context";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, CalendarClock, ChartPie, ChevronRight, CircleDollarSign, RefreshCw, Target, Wallet } from "lucide-react";
import {NetWorthSparkline} from "./net-worth-sparkline";
import Decimal from "decimal.js";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { IconChip } from "@/components/ui/icon-chip";
import { AccountValue } from "../accounts/shared";
import { loadCurrencies } from "@/lib/firefly/accounts-api";
import { loadCategoryInsight, loadDashboardBudgets, loadDashboardBills, loadDashboardGoals, loadRecent } from "@/lib/firefly/dashboard-api";
import { loadWorthSnapshot, loadWorthHistory } from "@/lib/firefly/combined-net-worth-api";
import { netWorthEntries } from "@/lib/firefly/combined-net-worth-model";
import { categoryBars, chartPoints, currencyChoices, dashboardRange, percentOf, shiftDay, summaryEntry, upcomingBills } from "@/lib/firefly/dashboard-model";
import type { SummaryEntry } from "@/lib/firefly/mappers/dashboard";
import type { Currency } from "@/lib/firefly/mappers";
import { budgetProgress, type DateRange } from "@/lib/firefly/budgets-model";
import { absoluteDecimal, compareDecimal, negateDecimal } from "@/lib/money/decimal";
import { emptyFilters, rangeForPeriod, transactionRows } from "@/lib/firefly/transactions-model";
import { useGlobalPeriod } from "@/lib/shell/period-context";

function Widget({title,subtitle,href,children,className=""}:{title:string;subtitle?:string;href?:string;children:ReactNode;className?:string}) {
  return <Card className={`ledgerly-vault-widget min-w-0 space-y-4 ${className}`}><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-xl font-semibold tracking-tight">{title}</h2>{subtitle&&<p className="mt-1 text-sm leading-5 text-muted-foreground">{subtitle}</p>}</div>{href&&<Link prefetch={false} href={href} className="inline-flex shrink-0 items-center gap-1 rounded-md py-1 text-xs font-medium text-accent-foreground hover:underline">View all<ChevronRight size={14} aria-hidden="true"/></Link>}</div>{children}</Card>;
}
function Loading({label="Loading data"}:{label?:string}) { return <div role="status" aria-label={label} className="space-y-4">{[0,1,2].map(i=><div className="flex items-center gap-3" key={i}><Skeleton className="size-10 shrink-0"/><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2"/><Skeleton className="h-3 w-1/3"/></div><Skeleton className="h-5 w-16"/></div>)}</div>; }
function Failure({error,retry}:{error:Error;retry:()=>void}) {return <div role="alert" className="space-y-3 rounded-lg border border-border p-4"><p className="text-sm font-medium text-destructive">Could not load this widget</p><p className="break-words text-xs text-muted-foreground">{userErrorMessage(error)}</p><Button size="sm" variant="outline" onClick={retry}>Try again</Button></div>;}
function Empty({message,href,label}:{message:string;href?:string;label?:string}) {return <div className="rounded-lg border border-dashed border-border p-5 text-center"><p className="text-sm text-muted-foreground">{message}</p>{href&&<Link prefetch={false} className="mt-2 inline-block rounded-md text-sm font-medium text-accent-foreground hover:underline" href={href}>{label??"View details"}</Link>}</div>;}
function Value({entry,positive=false,size="body"}:{entry:SummaryEntry|undefined;positive?:boolean;size?:"body"|"large"|"hero"}) {
  if(!entry)return <span className="text-sm text-muted-foreground">Not reported</span>;
  return entry.value!==null?<AccountValue value={positive?absoluteDecimal(entry.value):entry.value} currency={entry.currency} size={size}/>:<span className="money-text break-words">{entry.formatted??"Not reported"}</span>;
}
// Keep the same plot footprint during the initial load and history requests.
function HistoryLoading() {
  return <div role="status" aria-label="Loading balance history" className="min-h-[236px] space-y-2 sm:min-h-[252px]">
    <div className="flex min-h-8 items-center justify-between gap-2"><Skeleton className="h-3 w-24 max-w-full animate-none"/><Skeleton className="h-5 w-28 max-w-full animate-none"/></div>
    <Skeleton className="h-28 w-full animate-none sm:h-32"/>
    <div className="flex h-4 items-center justify-between gap-2"><Skeleton className="h-3 w-12 animate-none"/><Skeleton className="h-3 w-12 animate-none"/></div>
    <Skeleton className="h-4 w-48 max-w-full animate-none"/>
    <Skeleton className="h-6 w-40 max-w-full animate-none"/>
  </div>;
}
function WorthLoading() {
  return <div role="status" aria-label="Loading net worth" className="ledgerly-vault-balances">
    <div className="ledgerly-vault-balance-loading min-w-0 p-4"><div className="mb-2 h-6"><Skeleton className="h-6 w-14 animate-none"/></div><div className="flex min-h-[72px] items-center ledgerly-balance-placeholder"><Skeleton className="h-10 w-48 max-w-full animate-none"/></div></div>
  </div>;
}
function NetWorthChart({range,entry}:{range:DateRange;entry:SummaryEntry}) {
  const q=useQuery({queryKey:["dashboard","history",range,entry.currency.code,entry.value],queryFn:({signal})=>loadWorthHistory(range,entry.currency.code,entry.value,signal),enabled:entry.value!==null,staleTime:60_000});
  const points=chartPoints(q.data??[]);
  if(entry.value===null)return <Empty message="Balance history is unavailable."/>;
  if(q.isPending)return <HistoryLoading/>;
  if(q.isError)return <Failure error={q.error} retry={()=>void q.refetch()}/>;
  if(points.length<2)return <div className="space-y-2 text-xs text-muted-foreground"><p>Not enough balance history to show a trend.</p>{q.data?.map(p=><div key={p.date} className="flex justify-between gap-2"><span>{p.date}</span><AccountValue value={p.value} currency={entry.currency}/></div>)}</div>;
  return <div className="min-h-[236px] sm:min-h-[252px]"><NetWorthSparkline points={points} currency={entry.currency}/></div>;
}
function Ring({percent,tone="var(--primary)"}:{percent:string|null;tone?:string}) {return <svg viewBox="0 0 44 44" className="size-12 shrink-0" role="img" aria-label={percent===null?"Progress unavailable":`${percent}% of target`}><circle cx="22" cy="22" r="18" stroke="var(--muted)" strokeWidth="4" fill="none"/><circle cx="22" cy="22" r="18" pathLength="100" stroke={tone} strokeWidth="4" strokeLinecap="round" fill="none" strokeDasharray={`${percent??"0"} 100`} transform="rotate(-90 22 22)"/><text x="22" y="25" textAnchor="middle" fontSize="9" fill="var(--foreground)">{percent===null?"—":`${new Decimal(percent).toFixed(0)}%`}</text></svg>;}
function BudgetsWidget({range,today}:{range:DateRange;today:string}) {
  const {dateLabel}=useDateLabels();
  const q=useQuery({queryKey:["dashboard","budgets",range],queryFn:({signal})=>loadDashboardBudgets(range,signal)});
  return <Widget title="Budget progress" subtitle="Spending against your budget limits" href="/budgets">{q.isPending?<Loading/>:q.isError?<Failure error={q.error} retry={()=>void q.refetch()}/>:!q.data.items.length?<Empty message="No active budgets yet." href="/budgets" label="Set a budget"/>:<div className="divide-y divide-border">{q.data.items.map(({budget,limits})=><div key={budget.id} className="space-y-3 py-3 first:pt-0 last:pb-0"><p className="text-sm font-semibold">{budget.name}</p>{!limits.length?<p className="text-xs text-muted-foreground">No limit in this range</p>:limits.slice(-2).reverse().map(limit=>{const p=budgetProgress(limit,today);return <div key={limit.id} className="flex flex-wrap items-center gap-3"><Ring percent={p.spent===null?null:p.fillPercent} tone={p.status==="Over budget"?"var(--destructive)":p.status==="Over pace"?"var(--warning)":"var(--primary)"}/><div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{dateLabel(limit.start)} – {dateLabel(limit.end)}</p><p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><AccountValue value={p.spent} currency={limit.currency}/> / <AccountValue value={limit.amount} currency={limit.currency}/></p></div><Badge tone={p.status==="Over budget"?"destructive":p.status==="Over pace"?"warning":p.status==="On track"?"success":"neutral"}>{p.status}</Badge></div>;})}{limits.length>2&&<p className="text-xs text-muted-foreground">Showing latest 2 of {limits.length} limits</p>}</div>)}{q.data.total>q.data.items.length&&<p className="pt-3 text-xs text-muted-foreground">Showing {q.data.items.length} of {q.data.total} active budgets</p>}</div>}</Widget>;
}
function BillsWidget({today}:{today:string}) {
  const {dateLabel}=useDateLabels();
  const end=shiftDay(today,30);const q=useQuery({queryKey:["dashboard","bills",today,end],queryFn:({signal})=>loadDashboardBills({start:today,end},signal)});
  const rows=upcomingBills(q.data??[],today,end);
  return <Widget title="Upcoming subscriptions" subtitle="Next 30 days · expected due dates" href="/subscriptions">{q.isPending?<Loading/>:q.isError?<Failure error={q.error} retry={()=>void q.refetch()}/>:!rows.length?<Empty message="No upcoming subscriptions." href="/subscriptions"/>:<div className="divide-y divide-border">{rows.slice(0,5).map(b=><div className="flex flex-wrap items-center gap-3 py-3 first:pt-0" key={b.id}><IconChip icon={CalendarClock} tone="accent"/><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{b.name}</p><p className="text-xs text-muted-foreground">{dateLabel(b.nextExpectedMatch!)}</p></div><div className="min-w-0 max-w-full text-right"><AccountValue value={b.minimumAmount} currency={b.currency}/>{compareDecimal(b.minimumAmount,b.maximumAmount)!==0&&<div className="text-xs text-muted-foreground">to <AccountValue value={b.maximumAmount} currency={b.currency}/></div>}</div></div>)}</div>}</Widget>;
}
function GoalsWidget() {
  const {dateLabel}=useDateLabels();
  const q=useQuery({queryKey:["dashboard","goals"],queryFn:({signal})=>loadDashboardGoals(signal)});const rows=(q.data??[]).filter(g=>g.active!==false);
  return <Widget title="Goals" subtitle="Progress toward your targets" href="/goals">{q.isPending?<Loading/>:q.isError?<Failure error={q.error} retry={()=>void q.refetch()}/>:!rows.length?<Empty message="No active goals yet." href="/goals"/>:<div className="divide-y divide-border">{rows.slice(0,4).map(g=>{const percent=g.currentAmount!==null&&g.targetAmount!==null?percentOf(g.currentAmount,g.targetAmount):null;return <div className="space-y-2 py-3 first:pt-0" key={g.id}><div className="flex items-center gap-3"><IconChip icon={Target} tone="accent"/><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{g.name}</p><p className="text-xs text-muted-foreground">{g.targetDate?`Target ${dateLabel(g.targetDate)}`:"No target date"}</p></div><Ring percent={percent}/></div><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>Saved <AccountValue value={g.currentAmount} currency={g.currency}/></span><span>Target <AccountValue value={g.targetAmount} currency={g.currency}/></span></div></div>;})}</div>}</Widget>;
}
function RecentWidget({range,period}:{range:DateRange;period:string}) {
  const {dateLabel}=useDateLabels();
  const q=useQuery({queryKey:["dashboard","recent",range],queryFn:({signal})=>loadRecent(range,signal)});
  const rows=transactionRows(q.data??[],{...emptyFilters,...range}).slice(0,6);
  return <Widget title="Recent transactions" subtitle="Latest entries in the selected period" href={`/transactions?period=${encodeURIComponent(period)}`}>{q.isPending?<Loading/>:q.isError?<Failure error={q.error} retry={()=>void q.refetch()}/>:!rows.length?<Empty message="No transactions in this period." href="/transactions"/>:<div className="divide-y divide-border">{rows.map(({key,split:s,day})=><div key={key} className="ledgerly-vault-transaction flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"><IconChip icon={s.type==="deposit"?ArrowDownLeft:s.type==="transfer"?ArrowLeftRight:ArrowUpRight} tone={s.type==="deposit"?"success":"accent"}/><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{s.description}</p><p className="break-words text-xs text-muted-foreground">{dateLabel(day)} · {s.type==="deposit"?splitAccountName(s,"destination"):splitAccountName(s,"source")}{s.category.name?` · ${s.category.name}`:""}{!ordinaryTransactionType(s.type)?` · ${transactionTypeLabel(s.type)}`:""}{s.reconciled===true?" · Reconciled":""}</p></div><div className="ledgerly-vault-transaction-amount min-w-0 max-w-full">{s.type==="transfer"?<TransferAmounts split={s}/>:<div className="text-right"><AccountValue value={s.type==="withdrawal"?negateDecimal(absoluteDecimal(s.amount)):s.amount} currency={s.currency}/><OriginalAmount split={s}/></div>}</div></div>)}</div>}</Widget>;
}
export function DashboardView({demo}:{demo:boolean}) {
  const {dateLabel}=useDateLabels();
  const period=useGlobalPeriod(), qc=useQueryClient();
  // Freeze the fictional demo calendar so the bundled dataset is always visible.
  const [now]=useState(()=>demo?new Date(2026,10,28,12):new Date());
  const range=dashboardRange(period,now), fullRange=rangeForPeriod(period,now), today=dashboardRange("Last 30 days",now).end;
  const summary=useQuery({queryKey:["dashboard","summary",range],queryFn:({signal})=>loadWorthSnapshot(range,signal)});
  const insight=useQuery({queryKey:["dashboard","categories",range],queryFn:({signal})=>loadCategoryInsight(range,signal)});
  const currencies=useQuery({queryKey:["dashboard","currencies"],queryFn:({signal})=>loadCurrencies(signal),staleTime:60_000});
  const [selected,setSelected]=useState("");
  const choices=[...new Set([...currencyChoices(summary.data?.rows??[],insight.data??[],currencies.data?.find(c=>c.primary)?.code),...(currencies.data??[]).map(c=>c.code),...(summary.data?.nativeBalances??[]).map(b=>b.code)])];
  const primary=currencies.data?.find(c=>c.primary)?.code;
  const code=choices.includes(selected)?selected:primary&&choices.includes(primary)?primary:choices[0]??"";
  const rows=summary.data?.rows??[], worthEntries=netWorthEntries(rows,primary), hero=summaryEntry(rows,code,"net-worth"), bars=categoryBars(insight.data??[],code);
  const metadata:Currency|undefined=currencies.data?.find(c=>c.code===code);
  const currency=hero?.currency??rows.find(r=>r.currency.code===code)?.currency??{code,symbol:metadata?.symbol??null,decimalPlaces:metadata?.decimalPlaces??null};
  // Presentation only: lead with the selected reported balance, never synthesize a missing entry.
  const selectedWorthEntries=worthEntries.filter(entry=>entry.currency.code===code);
  const supportingWorthEntries=worthEntries.filter(entry=>entry.currency.code!==code);
  const renderWorthBalance=(entry:SummaryEntry,emphasized:boolean)=><div key={entry.currency.code} className={`min-w-0 ledgerly-vault-balance ${emphasized?"ledgerly-vault-balance-main":"ledgerly-vault-balance-secondary"} ${entry.currency.code===code?"ledgerly-vault-balance-selected":""}`}><div className="ledgerly-vault-balance-label flex flex-wrap items-center gap-2"><Badge>{entry.currency.code}</Badge>{emphasized&&<span className="ledgerly-vault-balance-context text-xs font-medium">Net worth</span>}{entry.currency.code===primary?<span className="ledgerly-vault-designation text-xs text-muted-foreground">Primary currency</span>:entry.currency.code===code?<span className="ledgerly-vault-designation text-xs text-muted-foreground">Selected currency</span>:null}</div><div className="ledgerly-balance-total"><Value entry={entry} size="hero"/></div></div>;
  return <div className="ledgerly-vault space-y-4 sm:space-y-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Overview</p><h1 className="mt-1 text-[28px] font-semibold tracking-tight sm:text-[40px]">Dashboard</h1><p className="mt-1 text-sm text-muted-foreground">{dateLabel(range.start)} – {dateLabel(range.end)} · {period}</p></div><div className="flex items-center gap-2"><div className="w-28 shrink-0"><Select className="ledgerly-vault-currency-select" aria-label="Chart and cash-flow currency" value={code} disabled={!choices.length} onChange={e=>setSelected(e.target.value)}>{!choices.length&&<option value="">—</option>}{choices.map(c=><option key={c}>{c}</option>)}</Select></div><Button variant="outline" size="icon" aria-label="Refresh dashboard" title="Refresh dashboard" onClick={()=>void qc.invalidateQueries({queryKey:["dashboard"]})}><RefreshCw/></Button></div></div>
    <Card className="ledgerly-vault-hero min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Wallet size={17} aria-hidden="true"/>{summary.data&&summary.data.mode!=="native"?"Account balances by currency":"Net worth by currency"}</h2><p className="mt-1 text-xs text-muted-foreground">As of {dateLabel(range.end)}</p></div><span className="text-xs text-muted-foreground">No currency conversion</span></div>
      {summary.isPending?<div className="ledgerly-vault-overview"><WorthLoading/><div className="ledgerly-vault-history space-y-2"><p className="text-xs font-medium text-muted-foreground">Net worth history{code?` · ${code}`:""}</p><HistoryLoading/></div></div>:summary.isError?<Failure error={summary.error} retry={()=>void summary.refetch()}/>:summary.data.mode==="native"?<div className="ledgerly-vault-overview">
        {worthEntries.length?<div className="ledgerly-vault-balances">{worthEntries.length===1?worthEntries.map(entry=>renderWorthBalance(entry,true)):<>{selectedWorthEntries.map(entry=>renderWorthBalance(entry,true))}{supportingWorthEntries.length>0&&<div className="ledgerly-vault-supporting-balances">{supportingWorthEntries.map(entry=>renderWorthBalance(entry,false))}</div>}</>}</div>:<p className="text-sm text-muted-foreground">No net-worth totals available for this date.</p>}
        {hero&&<div className="ledgerly-vault-history space-y-2"><p className="text-xs font-medium text-muted-foreground">Net worth history · {code}</p><NetWorthChart key={code} range={range} entry={hero}/></div>}
      </div>:<div className="space-y-3"><p className="text-sm font-medium">Native account balances</p><p className="text-xs text-muted-foreground">Net worth is unavailable in the original currencies. Showing dated balances of currently active asset and liability accounts instead, regardless of their net-worth inclusion setting. These balances include applicable virtual adjustments and may differ from Firefly III’s own net worth.</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{summary.data.nativeBalances.map(b=>{const c=currencies.data?.find(c=>c.code===b.code);return <div key={b.code} className="min-w-0 rounded-lg bg-background/70 p-4"><p className="mb-2 text-xs text-muted-foreground">{b.code}</p><AccountValue value={b.value} currency={{code:b.code,symbol:c?.symbol??null,decimalPlaces:c?.decimalPlaces??null}} size="large"/></div>;})}</div>{!summary.data.nativeComplete&&<p className="text-xs text-muted-foreground">Some dated balances or account details are unavailable; the breakdown is incomplete.</p>}</div>}
      <div className="ledgerly-vault-cash space-y-3"><div className="ledgerly-vault-cash-heading flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><p className="text-xs font-medium text-muted-foreground">Cash flow · {code||"Selected currency"} · As classified by Firefly III</p><p className="text-xs text-muted-foreground">{dateLabel(range.start)} – {dateLabel(range.end)}</p></div>
      <div className="ledgerly-vault-cash-grid">{([{metric:"earned",label:"Income",icon:ArrowDownLeft},{metric:"spent",label:"Spending",icon:ArrowUpRight},{metric:"balance",label:"Saved this period",icon:CircleDollarSign}] as const).map(({metric,label,icon})=>{const entry=summaryEntry(rows,code,metric);const positiveTone=metric!=="spent"&&entry!==undefined&&entry.value!==null&&compareDecimal(entry.value,"0")>0;return <div className="ledgerly-vault-cash-cell min-w-0" key={metric}><div className="flex flex-wrap items-center gap-2"><IconChip icon={icon} tone={metric==="earned"?"success":"accent"}/><span className="text-xs font-medium text-muted-foreground">{label}</span>{code&&<span className="ledgerly-vault-metric-currency">{code}</span>}</div><div className={`mt-2 flex min-h-[42px] min-w-0 items-center ${positiveTone?"ledgerly-vault-cash-positive":""}`}>{summary.isPending?<Skeleton className="h-7 w-28 max-w-full animate-none"/>:summary.isError?<span className="text-xs text-muted-foreground">Unavailable</span>:<Value entry={entry} size="large" positive={metric==="spent"}/>}</div>{metric==="balance"&&<p className="mt-1 text-xs text-muted-foreground">Reported period balance, not goal contributions</p>}</div>;})}</div><p className="text-xs text-muted-foreground">Loan and debt principal movements can appear as income or spending in Firefly III.</p>{summary.data&&summary.data.mode!=="native"&&<p className="text-xs text-muted-foreground">Income and spending are unavailable in the original currency.</p>}</div></Card>
    <div className="ledgerly-vault-lower grid items-start gap-4"><div className="grid min-w-0 content-start gap-4"><RecentWidget range={range} period={period}/><Widget title="Spending by category" subtitle={`${code||"Selected currency"} · ${period} · Relative to largest category`} href="/reports">{insight.isPending?<Loading/>:insight.isError?<Failure error={insight.error} retry={()=>void insight.refetch()}/>:!bars.length?<Empty message="No spending in this currency and period is available." href="/transactions"/>:<div className="space-y-4">{bars.slice(0,6).map((r,i)=><div key={`${r.id}:${i}`} className="space-y-2"><div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><ChartPie size={15} className="shrink-0 text-accent-foreground"/><span className="break-words text-sm font-medium">{r.name}</span></div><AccountValue value={r.magnitude} currency={currency}/></div><div className="h-2 overflow-hidden rounded-full bg-muted"><svg className="block h-full w-full" viewBox="0 0 100 4" preserveAspectRatio="none" role="img" aria-label={`${r.percent??"0"}% of largest category`}><rect width={r.percent??"0"} height="4" fill="var(--primary)" opacity={i===0?1:0.65}/></svg></div></div>)}{bars.length>6&&<p className="text-xs text-muted-foreground">Showing top 6 of {bars.length} categories</p>}</div>}</Widget></div><div className="grid min-w-0 content-start gap-4"><BudgetsWidget range={fullRange} today={today}/><BillsWidget today={today}/><GoalsWidget/></div></div>
    <p className="text-xs leading-5 text-muted-foreground">Currencies are shown separately. Upcoming subscriptions and goals reflect current information, regardless of the selected period.</p></div>;
}
