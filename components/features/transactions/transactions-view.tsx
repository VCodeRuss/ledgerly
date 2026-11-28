"use client";
import { TransferAmounts } from "@/components/features/transactions/transfer-amounts";
import {useDateLabels} from "@/lib/shell/display-context";

import Link from "next/link";
import { AppearanceChip, TagLabel } from "../classification/appearance";
import { useState, useMemo, useRef, type ReactNode } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, ReceiptText, Search, X, Tag, Trash2, Check, SlidersHorizontal, ShoppingBasket, Coffee, Zap, Car, House, HeartPulse, Pencil } from "lucide-react";
import { useTransactionEditor } from "./transaction-editor";
import { canEdit } from "@/lib/firefly/transaction-editor-model";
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
import { loadTransactions, loadTransactionOptions, runBulk, type BulkAction } from "@/lib/firefly/transactions-api";
import { dailyTotals, displayRows, emptyFilters, filterError, editableGroup, transactionRows, type DisplayRow, type Filters, type TransactionRow } from "@/lib/firefly/transactions-model";
import { absoluteDecimal, negateDecimal } from "@/lib/money/decimal";
import type { Category, Tag as FireflyTag } from "@/lib/firefly/mappers";

const labels: Record<keyof Filters, string> = { search:"Search", start:"From", end:"To", account:"Account", category:"Category", tag:"Tag", type:"Type", min:"More than", max:"Less than", currency:"Currency" };
const typeLabels: Record<string, string> = { withdrawal:"Expense", deposit:"Income", transfer:"Transfer" };
function Field({ title, children }: { title: string; children: ReactNode }) { return <label className="block min-w-0 space-y-1.5"><span className="block text-xs font-medium text-muted-foreground">{title}</span>{children}</label>; }
function DayHeader({ item }: { item: Extract<DisplayRow, {kind:"day"}> }) {
  const {weekdayDateLabel:dayLabel}=useDateLabels();
  return <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/50 px-4 py-3 sm:px-5"><h2 className="text-sm font-semibold">{dayLabel(item.day)}</h2><div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{dailyTotals(item.rows).map(t => <span key={t.currency.code} className="inline-flex flex-wrap items-center gap-1.5"><span>In</span><AccountValue value={t.incoming} currency={t.currency}/><span className="ml-1">Out</span><AccountValue value={t.outgoing} currency={t.currency}/></span>)}</div></div>;
}
function Entry({ row, selected, toggle, categories, tags, busy, demo, categorize, edit }: { row: TransactionRow; selected: boolean; toggle: () => void; categories: Category[]; tags: FireflyTag[]; busy: boolean; demo: boolean; categorize: (id: string) => void; edit: () => void }) {
  const s = row.split;
  const editable = editableGroup(row.group);
  const name = (s.category.name ?? "").toLowerCase();
  const categoryIcon = /grocer|shopping|retail/.test(name) ? ShoppingBasket : /dining|coffee|food|restaurant/.test(name) ? Coffee : /utilit|electric|water|internet/.test(name) ? Zap : /transport|fuel|travel/.test(name) ? Car : /rent|housing|home/.test(name) ? House : /health|medical/.test(name) ? HeartPulse : null;
  const Icon = s.type === "deposit" ? ArrowDownLeft : s.type === "transfer" ? ArrowLeftRight : categoryIcon ?? (s.type === "withdrawal" ? ArrowUpRight : ReceiptText);
  const value = s.type === "withdrawal" ? negateDecimal(absoluteDecimal(s.amount)) : absoluteDecimal(s.amount);
  const category = categories.find(c => c.id === s.category.id || c.name === s.category.name);
  return <div className={`flex min-w-0 items-start gap-2 px-3 py-3 sm:items-center sm:gap-3 sm:px-5 sm:py-4 ${selected ? "bg-accent/40" : "hover:bg-muted/40"}`}>
    {!demo && editable && <input className="mt-3 size-4 shrink-0 accent-[var(--primary)] sm:mt-0" type="checkbox" aria-label={`Select group: ${s.description}`} checked={selected} disabled={busy} onChange={toggle}/>}
    {category && s.type !== "transfer" ? <AppearanceChip kind="category" id={category.id} demo={demo} serverColor={category.color} fallback={Icon} fallbackTone={s.type === "deposit" ? "green" : "neutral"} className="size-9 sm:size-10"/> : <IconChip icon={Icon} tone={s.type === "deposit" ? "success" : s.type === "transfer" ? "accent" : "neutral"} className="size-9 sm:size-10"/>}
    <div className="min-w-0 flex-1 space-y-1"><p className="break-words text-sm font-medium">{s.description}{row.group.splits.length > 1 && <span className="ml-2 text-xs font-normal text-muted-foreground">Split</span>}</p>
      <p className="break-words text-xs leading-5 text-muted-foreground">{s.source.name ?? "Unknown"} → {s.destination.name ?? "Unknown"}</p>
      {row.group.title && <p className="break-words text-xs text-muted-foreground">{row.group.title}</p>}
      {s.tags.length > 0 && <div className="flex flex-wrap gap-1">{s.tags.map((tag,i) => { const match = tags.find(t => t.name === tag); return match ? <TagLabel key={`${tag}:${i}`} id={match.id} name={tag} demo={demo}/> : <Badge key={`${tag}:${i}`}>{tag}</Badge>; })}</div>}
      <div className="sm:hidden"><CategoryPicker category={category} current={s.category.name} categories={categories} disabled={busy || demo || !editable || !s.journalId} change={categorize}/></div>
    </div>
    <div className="hidden w-40 shrink-0 sm:block"><CategoryPicker category={category} current={s.category.name} categories={categories} disabled={busy || demo || !editable || !s.journalId} change={categorize}/></div>
    {!demo&&canEdit(row.group)&&!row.group.id.startsWith("pending-")&&<Button variant="ghost" size="icon" aria-label={`Edit ${s.description}`} title="Edit transaction group" disabled={busy} onClick={edit} className="!size-8 !min-h-8 self-center"><Pencil/></Button>}
    <div className="max-w-[34%] shrink-0 text-right"><div className={s.type === "deposit" ? "text-success" : ""}>{s.type==="transfer"?<TransferAmounts split={s}/>:<AccountValue value={value} currency={s.currency}/>}</div><p className="mt-1 text-xs text-muted-foreground">{typeLabels[s.type] ?? s.type}</p></div>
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
    <div className="relative w-full" style={{height:v.getTotalSize()}}>{v.getVirtualItems().map(r=><div className="absolute left-0 top-0 w-full border-b border-border" key={r.key} data-index={r.index} ref={v.measureElement} style={{transform:`translateY(${r.start}px)`}}>{render(rows[r.index])}</div>)}</div>
  </div>;
}

export function TransactionsView({ initial, demo }: { initial: Filters; demo: boolean }) {
  const {openEdit}=useTransactionEditor();
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkTag, setBulkTag] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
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
  function field<K extends keyof Filters>(key: K, value: Filters[K]) { setDraft(old=>({...old,[key]:value})); }
  function apply(next: Filters) { setFilters(next);setDraft(next);setSelected([]);setConfirm(false);setFailures([]); }
  function toggle(id:string) { setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);setConfirm(false); }
  async function execute(ids:string[], action:BulkAction) {
    if(demo || !ids.length || lock.current)return;
    lock.current=true;setBusy(true);setConfirm(false);setFailures([]);
    try {
      const result=await runBulk(ids,action);
      setSelected(old=>old.filter(id=>!result.succeeded.includes(id)));
      setFailures(result.failed);
      await qc.invalidateQueries();
      toast.show({title:result.failed.length?"Some changes could not be confirmed":action.kind==="delete"?"Transactions deleted":"Transactions updated",description:`${result.succeeded.length} succeeded · ${result.failed.length} failed`,tone:result.failed.length?"error":"success"});
    } finally {lock.current=false;setBusy(false);}
  }
  function load() { if(query.hasNextPage && !query.isFetchingNextPage)void query.fetchNextPage(); }
  function render(item:DisplayRow) { return item.kind==="day"?<DayHeader item={item}/>:<Entry row={item.row} selected={active.includes(item.row.group.id)} toggle={()=>toggle(item.row.group.id)} categories={categories} tags={options.data?.tags ?? []} busy={busy} demo={demo} edit={()=>openEdit(item.row.group.id)} categorize={id=>{if(item.row.split.journalId)void execute([item.row.group.id],{kind:"category",categoryId:id,journalId:item.row.split.journalId});}}/>; }
  return <div className="mx-auto max-w-6xl space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">Transactions</h1><p className="mt-1 text-sm leading-6 text-muted-foreground">Every movement of your money, in one place.</p></div><div className="flex flex-wrap items-center gap-2"><Badge>{rows.length} entries loaded</Badge><Link href="/categories" className={buttonVariants({variant:"outline",size:"sm"})}><Tag/> Categories &amp; tags</Link></div></header>
    {demo && <p className="text-sm text-muted-foreground">Demo mode · Read-only sample transactions.</p>}
    <Toast message={toast.message} onDismiss={toast.dismiss}/>
    <Card className={`space-y-3 !p-4 ${expanded ? "" : "sticky top-[var(--ledgerly-header-height,70px)] z-10"}`}>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!error&&!busy)apply(draft);}}>
        <div className="flex flex-wrap gap-2"><div className="relative min-w-0 flex-1 basis-40"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" aria-hidden="true"/><Input className="pl-9" aria-label="Search transaction descriptions" placeholder="Search transactions…" value={draft.search} onChange={e=>field("search",e.target.value)}/></div><Button variant="outline" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><SlidersHorizontal/> Filters</Button><Button type="submit" disabled={busy||!!error}>Apply</Button></div>
        {expanded && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field title="From"><Input type="date" value={draft.start} onChange={e=>field("start",e.target.value)}/></Field>
          <Field title="To"><Input type="date" value={draft.end} onChange={e=>field("end",e.target.value)}/></Field>
          <Field title="Account"><Select value={draft.account} onChange={e=>field("account",e.target.value)}><option value="">All accounts</option>{options.data?.accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Field title="Category"><Select value={draft.category} onChange={e=>field("category",e.target.value)}><option value="">All categories</option>{categories.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}</Select></Field>
          <Field title="Tag"><Select value={draft.tag} onChange={e=>field("tag",e.target.value)}><option value="">All tags</option>{options.data?.tags.map(t=><option key={t.id} value={t.name}>{t.name}</option>)}</Select></Field>
          <Field title="Type"><Select value={draft.type} onChange={e=>field("type",e.target.value as Filters["type"])}><option value="">All types</option><option value="withdrawal">Expense</option><option value="deposit">Income</option><option value="transfer">Transfer</option></Select></Field>
          <Field title="More than"><Input inputMode="decimal" placeholder="0.00" value={draft.min} onChange={e=>field("min",e.target.value)}/></Field>
          <Field title="Less than"><Input inputMode="decimal" placeholder="0.00" value={draft.max} onChange={e=>field("max",e.target.value)}/></Field>
          <Field title="Currency"><Select value={draft.currency} onChange={e=>field("currency",e.target.value)}><option value="">All currencies</option>{options.data?.currencies.map(c=><option key={c.id} value={c.code}>{c.code}</option>)}</Select></Field>
          {options.isPending && <p role="status" className="self-end text-xs text-muted-foreground">Loading filter options…</p>}
          {options.isError && <div className="col-span-2 text-xs text-destructive" role="alert">Filter options unavailable. <Button variant="ghost" size="sm" onClick={()=>options.refetch()}>Retry</Button></div>}
        </div>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </form>
      <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">{(Object.keys(filters) as (keyof Filters)[]).filter(k=>filters[k]).map(k=><button type="button" disabled={busy} key={k} onClick={()=>apply({...filters,[k]:""})} className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-medium text-accent-foreground"><span>{labels[k]}: {k==="account"?options.data?.accounts.find(a=>a.id===filters[k])?.name??filters[k]:typeLabels[filters[k]]??filters[k]}</span><X className="size-3" aria-hidden="true"/><span className="sr-only">Remove filter</span></button>)}{Object.values(filters).some(Boolean)&&<Button variant="ghost" size="sm" disabled={busy} onClick={()=>apply({...emptyFilters})}>Clear all</Button>}</div>
    </Card>
    {!demo && <Card className="space-y-3 !p-4"><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" disabled={busy||!loadedIds.length} checked={loadedIds.length>0&&active.length===loadedIds.length} onChange={e=>{setSelected(e.target.checked?loadedIds:[]);setConfirm(false);}}/> Select displayed transaction groups</label><span className="text-xs text-muted-foreground">{active.length} selected · selection includes every split in a group; special entries are read-only</span></div>
      {active.length>0 && <><div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 basis-40"><Field title="Set category"><Select value={bulkCategory} onChange={e=>setBulkCategory(e.target.value)}><option value="">Choose category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field></div><Button variant="outline" disabled={busy||!bulkCategory} onClick={()=>void execute(active,{kind:"category",categoryId:bulkCategory})}><Check/> Categorize</Button><div className="min-w-0 flex-1 basis-40"><Field title="Add tag (keeps existing tags)"><Input value={bulkTag} onChange={e=>setBulkTag(e.target.value)} placeholder="Tag name"/></Field></div><Button variant="outline" disabled={busy||!bulkTag.trim()} onClick={()=>void execute(active,{kind:"tag",tag:bulkTag.trim()})}><Tag/> Tag</Button><Button variant="destructive" disabled={busy} onClick={()=>setConfirm(true)}><Trash2/> Delete</Button></div>
      {confirm && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive-surface p-3"><p className="text-sm font-medium text-destructive">Permanently delete {active.length} transaction groups, including every split?</p><p className="mt-1 text-xs text-muted-foreground">Firefly III cannot undo this deletion.</p><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setConfirm(false)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={()=>void execute(active,{kind:"delete"})}>Confirm deletion</Button></div></div>}</>}
      {busy && <p role="status" className="text-xs text-muted-foreground">Saving changes…</p>}
      {failures.length>0 && <div role="alert" className="space-y-1 text-xs text-destructive"><p>Some operations failed or could not be confirmed. Refresh and inspect before retrying.</p>{failures.map(f=><p key={f.id}>A selected transaction: {f.message}</p>)}</div>}
    </Card>}
    {query.isPending?<ListSkeleton/>:query.isError&&!query.data?<ErrorCard error={query.error} retry={()=>query.refetch()}/>:<>
      {!rows.length&&<EmptyState icon={ReceiptText} title={query.hasNextPage?"No matching entries loaded yet":"No transactions found"} description="Adjust your filters or load more results." action={<Button variant="outline" disabled={busy} onClick={()=>apply({...emptyFilters})}>Clear filters</Button>}/>}
      {rows.length>0&&<Card className="overflow-hidden !p-0"><div className="border-b border-border px-4 py-3 text-xs leading-5 text-muted-foreground sm:px-5">Daily totals include displayed income and expenses only, separately by currency. Transfers and special entries are excluded. Search shows matching transaction groups within the selected dates.</div>{display.length>200?<VirtualEntries rows={display} render={render} load={load} canLoad={query.hasNextPage&&!query.isFetchingNextPage&&!query.isFetchNextPageError}/>:<div className="divide-y divide-border">{display.map(item=><div key={item.key}>{render(item)}</div>)}</div>}</Card>}
      {query.isFetchNextPageError&&<p role="alert" className="text-sm text-destructive">Could not load the next page.</p>}
      {display.length>200 ? (query.hasNextPage && <div className="flex justify-center"><Button variant="outline" disabled={query.isFetchingNextPage} onClick={load}>{query.isFetchingNextPage?"Loading…":query.isFetchNextPageError?"Retry loading more":"Load more"}</Button></div>) : <More hasMore={query.hasNextPage} loading={query.isFetchingNextPage} failed={query.isFetchNextPageError} load={load}/>}
    </>}
  </div>;
}
