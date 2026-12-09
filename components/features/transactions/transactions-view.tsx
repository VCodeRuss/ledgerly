"use client";
import { TransferAmounts, OriginalAmount } from "@/components/features/transactions/transfer-amounts";
import {useDateLabels} from "@/lib/shell/display-context";

import Link from "next/link";
import dynamic from "next/dynamic";
import { AppearanceChip, TagLabel } from "../classification/appearance";
import { useState, useMemo, useRef, type ReactNode } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, ReceiptText, Search, X, Tag, Trash2, Check, SlidersHorizontal, ShoppingBasket, Coffee, Zap, Car, House, HeartPulse, Pencil } from "lucide-react";
import { SavedFilters } from "./saved-filters";
import { useTransactionEditor } from "./transaction-editor";
import { editRestriction } from "@/lib/firefly/transaction-editor-model";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { IconChip } from "@/components/ui/icon-chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Toast, useToast } from "@/components/ui/toast";
import { AccountValue, ErrorCard, ListSkeleton, More } from "../accounts/shared";
import { nextPage } from "@/lib/firefly/accounts-api";
import { loadTransactions, loadTransactionOptions, runBulk, previewBulk, executeBulkPlan, type BulkAction, type BulkPlan } from "@/lib/firefly/transactions-api";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { maxBulkGroups } from "@/lib/firefly/bulk-transaction-model";
import { dailyTotals, displayRows, emptyFilters, filterError, editableGroup, transactionRows, type DisplayRow, type Filters, type TransactionRow } from "@/lib/firefly/transactions-model";
import { absoluteDecimal, negateDecimal } from "@/lib/money/decimal";
import { groupMutationRestriction, transactionTypeLabel } from "@/lib/firefly/transaction-status";
import { splitAccountName } from "@/lib/firefly/transaction-display";
import type { Account, Category, Tag as FireflyTag } from "@/lib/firefly/mappers";

const TransactionLinksDialog = dynamic(()=>import("./transaction-links-dialog"),{ssr:false});

const labels: Record<keyof Filters, string> = { search:"Search", start:"From", end:"To", account:"Account", category:"Category", tag:"Tag", type:"Type", min:"Minimum amount", max:"Maximum amount", currency:"Currency", descriptionExact:"Description equals", notes:"Notes contain", internalReference:"Internal reference", externalId:"External ID" };
const typeLabels: Record<string, string> = { withdrawal:"Expense", deposit:"Income", transfer:"Transfer" };
function Field({ title, children }: { title: string; children: ReactNode }) { return <label className="block min-w-0 space-y-1.5"><span className="block text-xs font-medium text-muted-foreground">{title}</span>{children}</label>; }
function DayHeader({ item }: { item: Extract<DisplayRow, {kind:"day"}> }) {
  const {weekdayDateLabel:dayLabel}=useDateLabels();
  return <div className="ledgerly-ledger-day flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"><h2 className="text-sm font-semibold tracking-tight">{dayLabel(item.day)}</h2><div className="ledgerly-ledger-totals text-xs text-muted-foreground">{dailyTotals(item.rows).map(t => <span key={t.currency.code} className="ledgerly-ledger-currency"><span className="ledgerly-ledger-in"><span>In · {t.currency.code}</span><AccountValue value={t.incoming} currency={t.currency}/></span><span><span>Out · {t.currency.code}</span><AccountValue value={t.outgoing} currency={t.currency}/></span></span>)}</div></div>;
}
function Entry({ row, selected, toggle, categories, tags, busy, demo, categorize, edit, accounts, manageLinks, clone }: { row: TransactionRow; accounts: Account[]; selected: boolean; toggle: () => void; categories: Category[]; tags: FireflyTag[]; busy: boolean; demo: boolean; categorize: (id: string) => void; edit: () => void; manageLinks:()=>void; clone:()=>void }) {
  const s = row.split;
  const restriction = groupMutationRestriction(row.group);
  const editable = restriction === null;
  const editorRestriction = editRestriction(row.group, accounts);
  const name = (s.category.name ?? "").toLowerCase();
  const categoryIcon = /grocer|shopping|retail/.test(name) ? ShoppingBasket : /dining|coffee|food|restaurant/.test(name) ? Coffee : /utilit|electric|water|internet/.test(name) ? Zap : /transport|fuel|travel/.test(name) ? Car : /rent|housing|home/.test(name) ? House : /health|medical/.test(name) ? HeartPulse : null;
  const Icon = s.type === "deposit" ? ArrowDownLeft : s.type === "transfer" ? ArrowLeftRight : categoryIcon ?? (s.type === "withdrawal" ? ArrowUpRight : ReceiptText);
  const value = s.type === "withdrawal" ? negateDecimal(absoluteDecimal(s.amount)) : s.type === "deposit" ? absoluteDecimal(s.amount) : s.amount;
  const category = categories.find(c => c.id === s.category.id || c.name === s.category.name);
  return <div className={`ledgerly-ledger-row flex min-w-0 items-start gap-2 px-3 py-3 sm:items-center sm:gap-3 sm:px-5 sm:py-4 ${selected ? "bg-accent/40" : "hover:bg-muted/40"}`}>
    {!demo && editable && <input className="mt-3 size-4 shrink-0 accent-[var(--primary)] sm:mt-0" type="checkbox" aria-label={`Select group: ${s.description}`} checked={selected} disabled={busy} onChange={toggle}/>}
    {category && s.type !== "transfer" ? <AppearanceChip kind="category" id={category.id} demo={demo} serverColor={category.color} fallback={Icon} fallbackTone={s.type === "deposit" ? "green" : "neutral"} className="size-9 sm:size-10"/> : <IconChip icon={Icon} tone={s.type === "deposit" ? "success" : s.type === "transfer" ? "accent" : "neutral"} className="size-9 sm:size-10"/>}
    <div className="ledgerly-ledger-description min-w-0 flex-1 space-y-1"><p className="break-words text-sm font-semibold">{s.description}{row.group.splits.length > 1 && <span className="ml-2 text-xs font-normal text-muted-foreground">Split</span>}</p>
      <p className="break-words text-xs leading-5 text-muted-foreground">{splitAccountName(s,"source") ?? "Unknown"} → {splitAccountName(s,"destination") ?? "Unknown"}</p>
      {s.reconciled === true && <Badge>Reconciled</Badge>}
      {editorRestriction && !row.group.id.startsWith("pending-") && <p className="text-xs text-muted-foreground">{editorRestriction}</p>}
      {!demo&&s.journalId&&!row.group.id.startsWith("pending-")&&<Button variant="ghost" size="sm" aria-label={`Manage links for ${s.description}`} disabled={busy} onClick={manageLinks} className="!h-auto !min-h-7 !px-0 text-xs text-muted-foreground">Links</Button>}
      {!demo&&!editorRestriction&&!row.group.id.startsWith("pending-")&&<Button variant="ghost" size="sm" aria-label={`Clone ${s.description}`} disabled={busy} onClick={clone} className="!h-auto !min-h-7 !px-0 text-xs text-muted-foreground">Clone</Button>}
      {row.group.title && <p className="break-words text-xs text-muted-foreground">{row.group.title}</p>}
      {s.tags.length > 0 && <div className="flex flex-wrap gap-1">{s.tags.map((tag,i) => { const match = tags.find(t => t.name === tag); return match ? <TagLabel key={`${tag}:${i}`} id={match.id} name={tag} demo={demo}/> : <Badge key={`${tag}:${i}`}>{tag}</Badge>; })}</div>}
      <div className="ledgerly-ledger-category-compact"><CategoryPicker category={category} current={s.category.name} categories={categories} disabled={busy || demo || !editable || !s.journalId} change={categorize}/></div>
    </div>
    <div className="ledgerly-ledger-category-wide hidden w-40 shrink-0"><CategoryPicker category={category} current={s.category.name} categories={categories} disabled={busy || demo || !editable || !s.journalId} change={categorize}/></div>
    {!demo&&!editorRestriction&&!row.group.id.startsWith("pending-")&&<Button variant="ghost" size="icon" aria-label={`Edit ${s.description}`} title="Edit transaction group" disabled={busy} onClick={edit} className="!size-8 !min-h-8 self-center"><Pencil/></Button>}
    <div className="ledgerly-ledger-amount min-w-0 text-right"><div className={s.type === "deposit" ? "ledgerly-ledger-income text-success" : ""}>{s.type==="transfer"?<TransferAmounts split={s}/>:<><AccountValue value={value} currency={s.currency}/><OriginalAmount split={s}/></>}</div><p className="mt-1 text-xs text-muted-foreground">{transactionTypeLabel(s.type)}</p></div>
  </div>;
}
function CategoryPicker({ category, current, categories, disabled, change }: { category?: Category; current: string | null; categories: Category[]; disabled: boolean; change:(id:string)=>void }) {
  if (disabled || !categories.length) return <span className="break-words text-xs text-muted-foreground">{current ?? "Uncategorized"}</span>;
  return <Select className="h-9 border-transparent bg-transparent px-2 pr-8 text-xs hover:border-input" aria-label={`Category: ${current ?? "Uncategorized"}`} value={category?.id ?? ""} onChange={e=>{ if(e.target.value) change(e.target.value); }}><option value="" disabled>{current ?? "Uncategorized"}</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select>;
}
function VirtualEntries({ rows, render, load, canLoad }: { rows: DisplayRow[]; render:(row:DisplayRow)=>ReactNode; load:()=>void; canLoad:boolean }) {
  const parent = useRef<HTMLDivElement>(null);
  // The virtualizer measures variable-height transaction rows and day headers.
  // eslint-disable-next-line react-hooks/incompatible-library
  const v = useVirtualizer({ count:rows.length, getScrollElement:()=>parent.current, estimateSize:i=>rows[i].kind === "day" ? 60 : 86, overscan:10, getItemKey:i=>rows[i].key });
  return <div ref={parent} className="max-h-[65dvh] overflow-y-auto" tabIndex={0} role="region" aria-label="Transactions" onScroll={e=>{const el=e.currentTarget;if(canLoad && el.scrollHeight-el.scrollTop-el.clientHeight<320)load();}} onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==="Home"){e.preventDefault();v.scrollToIndex(0);}if(e.key==="End"){e.preventDefault();v.scrollToIndex(rows.length-1);}}}>
    <div className="relative w-full" style={{height:v.getTotalSize()}}>{v.getVirtualItems().map(r=><div className="ledgerly-ledger-item absolute left-0 top-0 w-full border-b border-border" key={r.key} data-index={r.index} ref={v.measureElement} style={{transform:`translateY(${r.start}px)`}}>{render(rows[r.index])}</div>)}</div>
  </div>;
}

export function TransactionsView({ initial, demo, filterScope }: { initial: Filters; demo: boolean; filterScope?: string | null }) {
  const {openEdit,openClone}=useTransactionEditor();
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkTag, setBulkTag] = useState("");
  const [bulkDestination,setBulkDestination]=useState("");
  const [plan,setPlan]=useState<BulkPlan|null>(null);
  const [completed,setCompleted]=useState<{id:string;label:string;message:string;ok:boolean}[]>([]);
  const [busy, setBusy] = useState(false);
  const [linkEntry,setLinkEntry]=useState<TransactionRow|null>(null);
  const [failures, setFailures] = useState<{id:string;message:string}[]>([]);
  const lock = useRef(false);
  const toast = useToast();
  const qc = useQueryClient();
  const options = useQuery({ queryKey:["transaction-options"], queryFn:({signal})=>loadTransactionOptions(signal) });
  const query = useInfiniteQuery({ queryKey:["transactions","list",filters], queryFn:({pageParam,signal})=>loadTransactions(filters,pageParam,signal), initialPageParam:1, getNextPageParam:nextPage });
  const rows = useMemo(()=>transactionRows(query.data?.pages.flatMap(p=>p.items) ?? [],filters),[query.data,filters]);
  const display = useMemo(()=>displayRows(rows),[rows]);
  const loadedIds = [...new Set(rows.filter(r=>editableGroup(r.group)).map(r=>r.group.id))];
  const active = selected.filter(id=>loadedIds.includes(id));
  const categories = options.data?.categories ?? [];
  const error = filterError(draft);
  const previewCategoryId=plan?.action.kind==="category"?plan.action.categoryId:null;
  function field<K extends keyof Filters>(key: K, value: Filters[K]) { setDraft(old=>({...old,[key]:value})); }
  function apply(next: Filters) { setFilters(next);setDraft(next);setSelected([]);setPlan(null);setFailures([]);setCompleted([]); }
  function toggle(id:string) { setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);setPlan(null); }
  async function execute(ids:string[], action:BulkAction) {
    if(demo || !ids.length || lock.current)return;
    lock.current=true;setBusy(true);setPlan(null);setFailures([]);
    try {
      const result=await runBulk(ids,action);
      setSelected(old=>old.filter(id=>!result.succeeded.includes(id)));
      setFailures(result.failed);
      await qc.invalidateQueries();
      toast.show({title:result.failed.length?"Some changes could not be confirmed":action.kind==="delete"?"Transactions deleted":"Transactions updated",description:`${result.succeeded.length} succeeded · ${result.failed.length} failed`,tone:result.failed.length?"error":"success"});
    } finally {lock.current=false;setBusy(false);}
  }
  async function prepare(ids:string[],action:BulkAction) {
    if(demo||lock.current||!ids.length)return;
    lock.current=true;setBusy(true);setPlan(null);setFailures([]);setCompleted([]);
    try{setPlan(await previewBulk(ids,action));}
    catch(e){toast.show({title:"Could not prepare bulk preview",description:userErrorMessage(e,"read"),tone:"error"});}
    finally{lock.current=false;setBusy(false);}
  }
  async function confirmPlan() {
    if(demo||lock.current||!plan||plan.blocked.length)return;
    const approved=plan;
    lock.current=true;setBusy(true);setPlan(null);setFailures([]);
    try{
      const result=await executeBulkPlan(approved);
      setCompleted(approved.groups.map(g=>({id:g.id,label:g.title??g.splits[0].description,ok:result.succeeded.includes(g.id),message:result.failed.find(f=>f.id===g.id)?.message??"Confirmed"})));
      setSelected(old=>old.filter(id=>!approved.groups.some(g=>g.id===id)));
      await qc.invalidateQueries();
      toast.show({title:result.failed.length?"Some changes could not be confirmed":"Bulk operation complete",description:`${result.succeeded.length} succeeded · ${result.failed.length} failed`,tone:result.failed.length?"error":"success"});
    }catch(e){toast.show({title:"Bulk operation could not be completed",description:userErrorMessage(e,"write"),tone:"error"});}
    finally{lock.current=false;setBusy(false);}
  }
  function load() { if(query.hasNextPage && !query.isFetchingNextPage)void query.fetchNextPage(); }
  function render(item:DisplayRow) { return item.kind==="day"?<DayHeader item={item}/>:<Entry row={item.row} accounts={options.data?.accounts ?? []} selected={active.includes(item.row.group.id)} toggle={()=>toggle(item.row.group.id)} categories={categories} tags={options.data?.tags ?? []} busy={busy} demo={demo} edit={()=>openEdit(item.row.group.id)} manageLinks={()=>setLinkEntry(item.row)} clone={()=>openClone(item.row.group.id)} categorize={id=>{if(item.row.split.journalId)void execute([item.row.group.id],{kind:"category",categoryId:id,journalId:item.row.split.journalId});}}/>; }
  return <div className="ledgerly-ledger mx-auto max-w-6xl space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[28px] font-semibold tracking-[-0.04em] sm:text-[40px]">Transactions</h1><p className="mt-1 text-sm leading-6 text-muted-foreground">Every movement of your money, in one place.</p></div><div className="flex flex-wrap items-center gap-2"><Badge>{rows.length} entries loaded</Badge><Link href="/categories" className={buttonVariants({variant:"outline",size:"sm"})}><Tag/> Categories &amp; tags</Link></div></header>
    {demo && <p className="text-sm text-muted-foreground">Demo mode · Read-only sample transactions.</p>}
    {linkEntry&&<TransactionLinksDialog key={linkEntry.key} entry={linkEntry} close={()=>setLinkEntry(null)}/>}
    <Toast message={toast.message} onDismiss={toast.dismiss}/>
    <Card className={`ledgerly-ledger-controls space-y-3 !p-4 ${expanded ? "" : "lg:sticky lg:top-[var(--ledgerly-header-height,70px)] lg:z-10"}`}>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!error&&!busy)apply(draft);}}>
        <div className="flex flex-wrap gap-2"><div className="relative min-w-0 flex-1 basis-40"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" aria-hidden="true"/><Input className="pl-9" aria-label="Search transaction descriptions" placeholder="Search transactions…" value={draft.search} onChange={e=>field("search",e.target.value)}/></div><Button variant="outline" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><SlidersHorizontal/> Filters</Button><Button type="submit" disabled={busy||!!error}>Apply</Button></div>
        {expanded && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field title="From"><Input type="date" value={draft.start} onChange={e=>field("start",e.target.value)}/></Field>
          <Field title="To"><Input type="date" value={draft.end} onChange={e=>field("end",e.target.value)}/></Field>
          <Field title="Account"><Select value={draft.account} onChange={e=>field("account",e.target.value)}><option value="">All accounts</option>{options.data?.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Field title="Category"><Select value={draft.category} onChange={e=>field("category",e.target.value)}><option value="">All categories</option>{categories.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}</Select></Field>
          <Field title="Tag"><Select value={draft.tag} onChange={e=>field("tag",e.target.value)}><option value="">All tags</option>{options.data?.tags.map(t=><option key={t.id} value={t.name}>{t.name}</option>)}</Select></Field>
          <Field title="Type"><Select value={draft.type} onChange={e=>field("type",e.target.value as Filters["type"])}><option value="">All types</option><option value="withdrawal">Expense</option><option value="deposit">Income</option><option value="transfer">Transfer</option></Select></Field>
          <Field title="Minimum amount"><Input inputMode="decimal" placeholder="0.00" value={draft.min} onChange={e=>field("min",e.target.value)}/></Field>
          <Field title="Maximum amount"><Input inputMode="decimal" placeholder="0.00" value={draft.max} onChange={e=>field("max",e.target.value)}/></Field>
          <Field title="Currency"><Select value={draft.currency} onChange={e=>field("currency",e.target.value)}><option value="">All currencies</option>{options.data?.currencies.map(c=><option key={c.id} value={c.code}>{c.code}</option>)}</Select></Field>
          <Field title="Description equals"><Input value={draft.descriptionExact} onChange={e=>field("descriptionExact",e.target.value)} maxLength={255}/></Field>
          <Field title="Notes contain"><Input value={draft.notes} onChange={e=>field("notes",e.target.value)} maxLength={255}/></Field>
          <Field title="Internal reference equals"><Input value={draft.internalReference} onChange={e=>field("internalReference",e.target.value)} maxLength={255}/></Field>
          <Field title="External ID equals"><Input value={draft.externalId} onChange={e=>field("externalId",e.target.value)} maxLength={255}/></Field>
          <p className="col-span-2 text-xs text-muted-foreground md:col-span-4">All conditions apply to the same entry. Amount and date boundaries are inclusive. Search may show only matching splits; group actions retrieve the complete transaction.</p>
          {options.isPending && <p role="status" className="self-end text-xs text-muted-foreground">Loading filter options…</p>}
          {options.isError && <div className="col-span-2 text-xs text-destructive" role="alert">Filter options unavailable. <Button variant="ghost" size="sm" onClick={()=>options.refetch()}>Retry</Button></div>}
        </div>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </form>
      {expanded&&filterScope&&<SavedFilters scope={filterScope} draft={draft} disabled={busy||!!error} apply={apply}/>}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Active filters">{(Object.keys(filters) as (keyof Filters)[]).filter(k=>filters[k]).map(k=><button type="button" disabled={busy} key={k} onClick={()=>apply({...filters,[k]:""})} className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-medium text-accent-foreground"><span>{labels[k]}: {k==="account"?options.data?.accounts.find(a=>a.id===filters[k])?.name??filters[k]:typeLabels[filters[k]]??filters[k]}</span><X className="size-3" aria-hidden="true"/><span className="sr-only">Remove filter</span></button>)}{Object.values(filters).some(Boolean)&&<Button variant="ghost" size="sm" disabled={busy} onClick={()=>apply({...emptyFilters})}>Clear all</Button>}</div>
    </Card>
    {!demo && <Card className="ledgerly-ledger-selection space-y-3 !p-4"><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" disabled={busy||!loadedIds.length} checked={loadedIds.length>0&&active.length===loadedIds.length} onChange={e=>{setSelected(e.target.checked?loadedIds:[]);setPlan(null);}}/> Select displayed transaction groups</label><span className="text-xs text-muted-foreground">{active.length} selected · selection includes every split in a group; reconciled and special groups are read-only</span></div>
      {active.length>0 && <><div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 basis-40"><Field title="Set category"><Select disabled={busy} value={bulkCategory} onChange={e=>{setBulkCategory(e.target.value);setPlan(null);}}><option value="">Choose category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field></div><Button variant="outline" disabled={busy||!bulkCategory||active.length>maxBulkGroups} onClick={()=>void prepare(active,{kind:"category",categoryId:bulkCategory})}><Check/> Categorize</Button><div className="min-w-0 flex-1 basis-40"><Field title="Add tag (keeps existing tags)"><Input disabled={busy} value={bulkTag} onChange={e=>{setBulkTag(e.target.value);setPlan(null);}} placeholder="Tag name"/></Field></div><Button variant="outline" disabled={busy||!bulkTag.trim()||active.length>maxBulkGroups} onClick={()=>void prepare(active,{kind:"tag",tag:bulkTag.trim()})}><Tag/> Tag</Button><Button variant="destructive" disabled={busy||active.length>maxBulkGroups} onClick={()=>void prepare(active,{kind:"delete"})}><Trash2/> Delete</Button></div>
      <div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 basis-40"><Field title="Replace expense counterparty"><Select value={bulkDestination} disabled={busy} onChange={e=>{setBulkDestination(e.target.value);setPlan(null);}}><option value="">Choose expense account</option>{options.data?.accounts.filter(a=>a.type==="expense"&&a.active===true).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field></div><Button variant="outline" disabled={busy||!bulkDestination||active.length>maxBulkGroups} onClick={()=>void prepare(active,{kind:"expense-counterparty",destinationId:bulkDestination})}>Reassign expenses</Button></div></>}
      {active.length>maxBulkGroups&&<p role="alert" className="text-xs text-destructive">Select at most 50 transaction groups for one bulk operation.</p>}
      {plan&&<div role="region" aria-label="Bulk operation preview" className="space-y-3 rounded-lg border border-border p-3">
        <h2 className="text-sm font-semibold">Review bulk changes</h2>
        <p className="text-xs text-muted-foreground">{plan.groups.length} complete groups · {plan.groups.reduce((n,g)=>n+g.splits.length,0)} entries. All splits are included, even if hidden by the current filters.</p>
        {plan.action.kind==="delete"?<p className="text-sm text-destructive">Permanently delete these groups and every split? Firefly III cannot undo this deletion.</p>:plan.action.kind==="category"?<p className="text-sm">Set category: {categories.find(c=>c.id===previewCategoryId)?.name??plan.action.categoryId}</p>:plan.action.kind==="tag"?<p className="text-sm">Add tag: {plan.action.tag} (keeps existing tags)</p>:<p className="text-sm">Reassign to: {plan.target?.name??"Unavailable expense account"}</p>}
        <div className="max-h-80 space-y-2 overflow-y-auto" tabIndex={0} role="region" aria-label="All affected entries">{plan.groups.map(g=><div key={g.id} className="space-y-1 border-b border-border pb-2"><p className="text-xs font-medium">{g.title??g.splits[0].description} · Group {g.id}</p>{g.splits.map((s,i)=><div key={`${s.journalId??"missing"}:${i}`} className="break-words text-xs text-muted-foreground"><p>{s.description} · {s.date.slice(0,10)} · <AccountValue value={s.amount} currency={s.currency}/></p><p>{splitAccountName(s,"source")??"Unknown"} → {splitAccountName(s,"destination")??"Unknown"}</p>{plan.action.kind==="category"&&<p>Current category: {s.category.name??"Uncategorized"}</p>}{plan.action.kind==="tag"&&<p>Current tags: {s.tags.join(", ")||"None"}</p>}</div>)}</div>)}</div>
        {plan.blocked.length>0&&<div role="alert" className="space-y-1 text-xs text-destructive"><p>Nothing will be submitted. Remove blocked groups and prepare a new preview.</p>{plan.blocked.map(f=><p key={f.id}>Group {f.id}: {f.message}</p>)}</div>}
        <p className="text-xs text-muted-foreground">Changes are independent, not atomic. Each group is checked again before writing. Rules and webhooks are disabled for updates.</p>
        <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>setPlan(null)}>Cancel</Button><Button variant={plan.action.kind==="delete"?"destructive":"default"} disabled={busy||plan.blocked.length>0||!plan.groups.length} onClick={()=>void confirmPlan()}>{plan.action.kind==="delete"?"Confirm deletion":"Confirm changes"}</Button></div>
      </div>}
      {completed.length>0&&<div role="region" aria-label="Bulk operation results" className="space-y-1 text-xs"><p className="font-medium">{completed.filter(r=>r.ok).length} confirmed · {completed.filter(r=>!r.ok).length} failed or unconfirmed</p>{completed.map(r=><p key={r.id} className={r.ok?"text-muted-foreground":"text-destructive"}>{r.label} (group {r.id}): {r.message}</p>)}{completed.some(r=>!r.ok)&&<p>Inspect the records before selecting them again. No automatic retry was performed.</p>}</div>}
      {busy && <p role="status" className="text-xs text-muted-foreground">Saving changes…</p>}
      {failures.length>0 && <div role="alert" className="space-y-1 text-xs text-destructive"><p>Some operations failed or could not be confirmed. Refresh and inspect before retrying.</p>{failures.map(f=><p key={f.id}>A selected transaction: {f.message}</p>)}</div>}
    </Card>}
    {query.isPending?<ListSkeleton/>:query.isError&&!query.data?<ErrorCard error={query.error} retry={()=>query.refetch()}/>:<>
      {!rows.length&&<EmptyState icon={ReceiptText} title={query.hasNextPage?"No matching entries loaded yet":"No transactions found"} description="Adjust your filters or load more results." action={<Button variant="outline" disabled={busy} onClick={()=>apply({...emptyFilters})}>Clear filters</Button>}/>}
      {rows.length>0&&<Card className="ledgerly-ledger-book overflow-hidden !p-0"><div className="ledgerly-ledger-note border-b border-border px-4 py-3 text-xs leading-5 text-muted-foreground sm:px-5">Daily totals include displayed income and expenses only, separately by currency. Transfers and special entries are excluded. Search shows matching entries from loaded pages. A split group may contain additional entries not shown.</div>{display.length>200?<VirtualEntries rows={display} render={render} load={load} canLoad={query.hasNextPage&&!query.isFetchingNextPage&&!query.isFetchNextPageError}/>:<div className="divide-y divide-border">{display.map(item=><div className="ledgerly-ledger-item" key={item.key}>{render(item)}</div>)}</div>}</Card>}
      {query.isFetchNextPageError&&<p role="alert" className="text-sm text-destructive">Could not load the next page.</p>}
      {display.length>200 ? (query.hasNextPage && <div className="flex justify-center"><Button variant="outline" disabled={query.isFetchingNextPage} onClick={load}>{query.isFetchingNextPage?"Loading…":query.isFetchNextPageError?"Retry loading more":"Load more"}</Button></div>) : <More hasMore={query.hasNextPage} loading={query.isFetchingNextPage} failed={query.isFetchNextPageError} load={load}/>}
    </>}
  </div>;
}
