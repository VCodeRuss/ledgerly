"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { EverydayDeleteDialog } from "../everyday-delete-dialog";
import type { DeleteTarget } from "@/lib/firefly/everyday-delete-model";
import {useDateLabels} from "@/lib/shell/display-context";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Toast, useToast } from "@/components/ui/toast";
import { AccountValue, ErrorCard } from "../accounts/shared";
import { localDay } from "@/lib/firefly/accounts-model";
import { loadCurrencies } from "@/lib/firefly/accounts-api";
import { loadBudgets, loadBudgetLimits, saveBudget, saveBudgetLimit } from "@/lib/firefly/budgets-api";
import { budgetProgress, monthRange, type DateRange, type LimitForm, type PaceStatus } from "@/lib/firefly/budgets-model";
import { negateDecimal } from "@/lib/money/decimal";
import type { Budget, BudgetLimit } from "@/lib/firefly/mappers";

type Target = { kind: "budget"; budget?: Budget } | { kind: "limit"; budget: Budget; limit?: BudgetLimit };
const tones: Record<PaceStatus, "neutral" | "success" | "warning" | "destructive"> = { "On track": "success", "Over pace": "warning", "Over budget": "destructive", Upcoming: "neutral", Unavailable: "neutral" };
function monthLabel(value: string) { return new Intl.DateTimeFormat(undefined,{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(`${value}-01T12:00:00Z`)); }
function shiftMonth(value: string, step: number) { const date = new Date(`${value}-01T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + step); return date.toISOString().slice(0,7); }
function errorText(error: unknown) { return userErrorMessage(error, "write"); }
function Field({ title, children }: { title: string; children: ReactNode }) { return <label className="block space-y-2 text-sm font-medium"><span>{title}</span>{children}</label>; }
function Loading() { return <div aria-busy="true" aria-label="Loading budgets" className="space-y-3"><Skeleton className="h-5 w-32"/><Skeleton className="h-9 w-40"/><Skeleton className="h-3 w-full"/><Skeleton className="h-4 w-24"/></div>; }

export function BudgetsView({ demo }: { demo: boolean }) {
  const [month,setMonth] = useState(() => localDay().slice(0,7));
  const [target,setTarget] = useState<Target | null>(null);
  const [deleting,setDeleting]=useState<DeleteTarget|null>(null);
  const range = monthRange(month);
  const today = localDay();
  const qc = useQueryClient();
  const toast = useToast();
  const query = useQuery({queryKey:["budgets",range.start,range.end],queryFn:({signal})=>loadBudgets(range,signal)});
  const budgets = query.data ?? [];
  return <div className="mx-auto max-w-6xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">Budgets</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Know what you have left, and whether your spending is on pace.</p></div><Button disabled={demo||query.isPending||query.isError} onClick={()=>setTarget({kind:"budget"})}><Plus/>New budget</Button></header>
    <Card className="flex flex-col items-stretch gap-3 !py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Previous month" disabled={month<="1970-02"} onClick={()=>setMonth(m=>shiftMonth(m,-1))}><ChevronLeft/></Button>
        <CalendarDays className="hidden size-4 text-muted-foreground sm:block" aria-hidden="true"/>
        <h2 className="min-w-0 flex-1 text-center text-sm font-semibold sm:min-w-32 sm:text-base">{monthLabel(month)}</h2>
        <Button variant="ghost" size="icon" aria-label="Next month" disabled={month>="2037-12"} onClick={()=>setMonth(m=>shiftMonth(m,1))}><ChevronRight/></Button>
      </div>
      <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
        <Input type="month" aria-label="Budget month" min="1970-02" max="2037-12" value={month} onChange={e=>{const v=e.target.value;if(/^\d{4}-(0[1-9]|1[0-2])$/.test(v)&&v>="1970-02"&&v<="2037-12")setMonth(v);}} className="w-full sm:w-56"/>
        <Button variant="outline" size="sm" onClick={()=>setMonth(today.slice(0,7))}>This month</Button>
      </div>
    </Card>
    {demo&&<p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Demo mode · Read-only. Sample budgets are available from September to November 2026.</p>}
    {query.isPending ? <div className="grid gap-4 xl:grid-cols-2">{[0,1,2].map(i=><Card key={i}><Loading/></Card>)}</div> : query.isError ? <ErrorCard error={query.error} retry={()=>void query.refetch()}/> : budgets.length===0 ? <EmptyState icon={Wallet} title="No budgets yet" description="Create a budget, then set a spending limit for a period." action={!demo?<Button onClick={()=>setTarget({kind:"budget"})}>New budget</Button>:undefined}/> : <div className="grid items-start gap-4 xl:grid-cols-2">{budgets.map(budget=><BudgetCard key={budget.id} budget={budget} range={range} today={today} demo={demo} edit={setTarget} remove={setDeleting}/>)}</div>}
    <p className="text-xs leading-5 text-muted-foreground">Spending covers the full budget period. The pace marker shows how much time has passed, not a forecast. Currencies are kept separate.</p>
    {deleting&&<EverydayDeleteDialog target={deleting} close={()=>setDeleting(null)} onDeleted={()=>{setDeleting(null);toast.show({title:"Deleted",tone:"success"});}}/>}
    {target&&<BudgetDialog target={target} range={range} onClose={()=>setTarget(null)} onSaved={()=>{setTarget(null);void qc.invalidateQueries();toast.show({title:target.kind==="budget"?"Budget saved":"Limit saved",tone:"success"});}}/>}
    <div className="fixed bottom-24 right-4 z-40 w-[min(360px,calc(100%-2rem))] lg:bottom-6"><Toast message={toast.message} onDismiss={toast.dismiss}/></div>
  </div>;
}
function BudgetCard({budget,range,today,demo,edit,remove}:{budget:Budget;range:DateRange;today:string;demo:boolean;edit:(target:Target)=>void;remove:(target:DeleteTarget)=>void}) {
  const query=useQuery({queryKey:["budget-limits",budget.id,range.start,range.end],queryFn:({signal})=>loadBudgetLimits(budget.id,range,signal)});
  return <Card className="min-w-0 space-y-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="break-words text-xl font-semibold tracking-tight">{budget.name}</h2><p className="mt-1 text-xs text-muted-foreground">{budget.active===false?"Inactive budget":"Spending budget"}</p></div>{!demo&&<div className="flex shrink-0 gap-1"><Button variant="ghost" size="icon" aria-label={`Edit ${budget.name}`} title="Edit budget" onClick={()=>edit({kind:"budget",budget})}><Pencil/></Button><Button variant="ghost" size="icon" className="text-destructive" aria-label={`Delete ${budget.name}`} title="Delete budget" onClick={()=>remove({kind:"budget",record:budget})}><Trash2/></Button></div>}</div>
    {query.isPending?<Loading/>:query.isError?<ErrorCard error={query.error} retry={()=>void query.refetch()}/>:query.data.length===0?<div className="space-y-3 rounded-lg border border-dashed border-input p-4"><p className="text-sm font-medium">No limit for this period</p><p className="text-xs leading-5 text-muted-foreground">Set a limit to see spending and pace.</p>{budget.spent!==null&&budget.spent.map((row,i)=><div key={i} className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span>Reported spending · {row.currency.code}</span><AccountValue value={negateDecimal(row.amount)} currency={row.currency}/></div>)}</div>:query.data.map(limit=><LimitCard key={limit.id} limit={limit} today={today} onEdit={demo?undefined:()=>edit({kind:"limit",budget,limit})} onDelete={demo?undefined:()=>remove({kind:"limit",record:limit,budget})}/>)}
    {!demo&&<Button variant="outline" className="w-full" disabled={query.isPending||query.isError} onClick={()=>edit({kind:"limit",budget})}><Plus/>Add period limit</Button>}
  </Card>;
}
function LimitCard({limit,today,onEdit,onDelete}:{limit:BudgetLimit;today:string;onEdit?:()=>void;onDelete?:()=>void}) {
  const {dateLabel}=useDateLabels();
  const p=budgetProgress(limit,today), tone=tones[p.status];
  const fill=tone==="destructive"?"var(--destructive)":tone==="warning"?"var(--warning)":"var(--primary)";
  return <section className="space-y-4 rounded-lg border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{dateLabel(limit.start)} – {dateLabel(limit.end)} · {limit.currency.code??"Currency unavailable"}</span><Badge tone={tone}>{p.status}</Badge></div>
    <div className="grid grid-cols-2 gap-3"><div className="min-w-0"><p className="text-xs text-muted-foreground">Spent</p><div className="mt-1"><AccountValue value={p.spent} currency={limit.currency} size="large"/></div></div><div className="min-w-0 text-right"><p className="text-xs text-muted-foreground">Remaining</p><div className="mt-1"><AccountValue value={p.remaining} currency={limit.currency} size="large"/></div></div></div>
    {p.spent!==null?<><svg role="img" aria-label={`Budget used: ${p.fillPercent}% of scale; pace marker ${p.pacePercent}%`} viewBox="0 0 100 6" preserveAspectRatio="none" className="h-3 w-full overflow-visible"><rect x="0" y="1" width="100" height="4" rx="1" fill="var(--muted)"/><rect x="0" y="1" width={p.fillPercent} height="4" rx="1" fill={fill}/><line x1={p.pacePercent} x2={p.pacePercent} y1="0" y2="6" stroke="var(--foreground)" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{p.timing.elapsed} of {p.timing.days} days · marker {p.pacePercent}%</span><span className="flex items-center gap-1">Limit <AccountValue value={limit.amount} currency={limit.currency}/></span></div></>:<div className="space-y-2 text-xs text-muted-foreground"><p>Spending is unavailable in this currency.</p><div className="flex justify-between gap-2">Limit <AccountValue value={limit.amount} currency={limit.currency}/></div>{limit.spent?.map((row,i)=><div className="flex justify-between gap-2" key={i}><span>Reported spending · {row.currency.code??"Unknown currency"}</span><AccountValue value={negateDecimal(row.amount)} currency={row.currency}/></div>)}</div>}
    {limit.notes&&<p className="break-words text-xs text-muted-foreground">{limit.notes}</p>}<div className="flex flex-wrap gap-2">{onEdit&&<Button variant="ghost" size="sm" onClick={onEdit}><Pencil/>Edit limit</Button>}{onDelete&&<Button variant="ghost" size="sm" className="text-destructive" onClick={onDelete}><Trash2/>Delete limit</Button>}</div>
  </section>;
}
function BudgetDialog({target,range,onClose,onSaved}:{target:Target;range:DateRange;onClose:()=>void;onSaved:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null), submitted=useRef(false);
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();};},[]);
  const existing=target.kind==="limit"?target.limit:undefined;
  const [name,setName]=useState(target.budget?.name??""),[active,setActive]=useState(target.budget?.active!==false);
  const [form,setForm]=useState<LimitForm>({amount:existing?.amount??"",currencyCode:existing?.currency.code??"",start:existing?.start.slice(0,10)??range.start,end:existing?.end.slice(0,10)??range.end,notes:existing?.notes??""});
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const currencies=useQuery({queryKey:["budget-currencies"],queryFn:({signal})=>loadCurrencies(signal),enabled:target.kind==="limit"});
  const currencyCode=existing ? existing.currency.code??"" : form.currencyCode||currencies.data?.find(c=>c.primary)?.code||currencies.data?.[0]?.code||"";
  function field<K extends keyof LimitForm>(key:K,value:LimitForm[K]){setForm(f=>({...f,[key]:value}));}
  async function submit(e:FormEvent){e.preventDefault();if(submitted.current)return;submitted.current=true;setBusy(true);setError("");try{if(target.kind==="budget")await saveBudget(name,active,target.budget?.id);else await saveBudgetLimit(target.budget.id,{...form,currencyCode},existing);onSaved();}catch(e){setError(errorText(e));}finally{submitted.current=false;setBusy(false);}}
  return <dialog ref={ref} aria-labelledby="budget-dialog-title" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-5 text-foreground shadow-card sm:inset-0 sm:m-auto sm:w-[calc(100%_-_2rem)] sm:max-w-lg sm:rounded-xl sm:p-6"><form onSubmit={submit} className="space-y-5"><div className="flex items-start justify-between gap-3"><div><h2 id="budget-dialog-title" className="text-xl font-semibold tracking-tight">{target.kind==="budget"?(target.budget?"Edit budget":"New budget"):(existing?"Edit period limit":"New period limit")}</h2><p className="mt-2 text-sm text-muted-foreground">{target.kind==="limit"?target.budget.name:"Create a budget, then add spending limits."}</p></div><Button size="icon" variant="ghost" aria-label="Close" disabled={busy} onClick={onClose}><X/></Button></div>
    {target.kind==="budget"?<><Field title="Name"><Input required maxLength={100} value={name} disabled={busy} onChange={e=>setName(e.target.value)} placeholder="e.g. Groceries"/></Field><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={active} disabled={busy} onChange={e=>setActive(e.target.checked)}/>Active budget</label></>:<><Field title="Limit amount"><Input required inputMode="decimal" value={form.amount} disabled={busy} onChange={e=>field("amount",e.target.value)} placeholder="0.00"/></Field><Field title="Currency"><Select required value={currencyCode} disabled={busy||!!existing||currencies.isPending||currencies.isError} onChange={e=>field("currencyCode",e.target.value)}><option value="">Select currency</option>{existing?.currency.code&&!currencies.data?.some(c=>c.code===existing.currency.code)&&<option value={existing.currency.code}>{existing.currency.code}</option>}{currencies.data?.map(c=><option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</Select></Field>{currencies.isError&&<p role="alert" className="text-sm text-destructive">Unable to load currencies. <Button variant="ghost" size="sm" onClick={()=>void currencies.refetch()}>Retry</Button></p>}<div className="grid gap-3 sm:grid-cols-2"><Field title="Start date"><Input required type="date" value={form.start} disabled={busy} onChange={e=>field("start",e.target.value)}/></Field><Field title="End date"><Input required type="date" value={form.end} disabled={busy} onChange={e=>field("end",e.target.value)}/></Field></div><Field title="Notes (optional)"><textarea rows={3} className="w-full rounded-md border border-input bg-card p-3 text-sm font-normal" value={form.notes} disabled={busy} onChange={e=>field("notes",e.target.value)}/></Field></>}
    {error&&<p role="alert" className="break-words text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy||(target.kind==="limit"&&!currencyCode)}>{busy?"Saving…":"Save"}</Button></div></form></dialog>;
}
