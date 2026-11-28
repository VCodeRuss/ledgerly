"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowLeft, Plus, Search, Tag as TagIcon, Shapes, Pencil, Trash2, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Toast, useToast } from "@/components/ui/toast";
import { ErrorCard, ListSkeleton } from "../accounts/shared";
import { WindowedList } from "../accounts/windowed-list";
import { loadClassification, saveCategory, saveTag, deleteClassification } from "@/lib/firefly/classification-api";
import { categoryBody, tagBody, colorFromHex, colors, iconNames, type Kind, type Appearance, type Color, type IconName } from "@/lib/firefly/classification-model";
import type { Category, Tag } from "@/lib/firefly/mappers";
import { AppearanceChip, useAppearance, writeAppearance } from "./appearance";

type Item = { kind: "category"; value: Category } | { kind: "tag"; value: Tag };
type Target = { kind: Kind; item?: Item; action: "edit" | "delete" };
const title = (kind: Kind) => kind === "category" ? "Category" : "Tag";
function detail(item: Item) { return item.kind === "category" ? item.value.notes : item.value.description; }
function message(e: unknown) { return userErrorMessage(e, "write"); }

export function ClassificationView({ demo }: { demo: boolean }) {
  const [kind, setKind] = useState<Kind>("category");
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const toast = useToast();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["classification"], queryFn: ({ signal }) => loadClassification(signal) });
  const all: Item[] = kind === "category" ? (query.data?.categories ?? []).map(value => ({ kind: "category", value })) : (query.data?.tags ?? []).map(value => ({ kind: "tag", value }));
  const items = all.filter(item => `${item.value.name} ${detail(item) ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b) => a.value.name.localeCompare(b.value.name));
  function refreshed() {
    // Transaction autocomplete, transaction rows and account activity must reflect server changes.
    void qc.invalidateQueries({ queryKey: ["classification"] });
    void qc.invalidateQueries({ queryKey: ["transaction-options"] });
    void qc.invalidateQueries({ queryKey: ["transactions"] });
    void qc.invalidateQueries({ queryKey: ["accounts"] });
    void qc.invalidateQueries({ queryKey: ["transaction-editor"] });
    void qc.invalidateQueries({ queryKey: ["description-suggestions"] });
  }
  const add = () => setTarget({ kind, action: "edit" });
  return <div className="mx-auto max-w-6xl space-y-6">
    <Link href="/transactions" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={16}/> Transactions</Link>
    <header className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">Categories &amp; tags</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Organize your transactions with categories and reusable labels.</p></div><Button onClick={add} disabled={demo || query.isPending || query.isError}><Plus/> New {kind}</Button></header>
    {demo && <Card className="text-sm text-muted-foreground">Demo mode is read-only. Connect to Firefly III to manage categories and tags.</Card>}
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4"><div role="group" aria-label="Categories or tags" className="flex gap-1 rounded-lg bg-muted p-1">{(["category","tag"] as const).map(k => <Button key={k} size="sm" variant="ghost" aria-pressed={kind === k} className={kind === k ? "bg-card shadow-card" : "text-muted-foreground"} onClick={() => {setKind(k);setSearch("");}}>{k === "category" ? "Categories" : "Tags"}{query.data && <span className="text-xs text-muted-foreground">{k === "category" ? query.data.categories.length : query.data.tags.length}</span>}</Button>)}</div><div className="relative w-full sm:w-64"><Search size={16} className="absolute left-3 top-3.5 text-muted-foreground" aria-hidden="true"/><Input className="pl-9" value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search ${kind === "category" ? "categories" : "tags"}…`} aria-label="Search categories or tags"/></div></div>
      {query.isPending ? <ListSkeleton/> : query.isError ? <ErrorCard error={query.error} retry={() => void query.refetch()}/> : items.length === 0 ? <EmptyState icon={kind === "category" ? Shapes : TagIcon} title={search ? "No matching results" : `No ${kind === "category" ? "categories" : "tags"} yet`} description={search ? "Try another search term." : `Create a ${kind} to organize your transactions.`} action={search ? <Button variant="outline" onClick={() => setSearch("")}>Clear search</Button> : !demo ? <Button onClick={add}>New {kind}</Button> : undefined}/> : <WindowedList items={items} itemKey={item => item.value.id} label={`${kind} list`} render={item => <div className="flex items-center gap-3 py-3 sm:gap-4"><AppearanceChip kind={item.kind} id={item.value.id} demo={demo} serverColor={item.kind === "category" ? item.value.color : null} fallback={item.kind === "category" ? Shapes : TagIcon}/><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{item.value.name}</p>{detail(item) && <p className="mt-1 line-clamp-2 break-words text-xs leading-5 text-muted-foreground">{detail(item)}</p>}</div>{!demo && <div className="flex shrink-0 gap-1"><Button variant="ghost" size="icon" aria-label={`Edit ${item.value.name}`} title="Edit" onClick={() => setTarget({ kind: item.kind, item, action:"edit" })}><Pencil/></Button><Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${item.value.name}`} title="Delete" onClick={() => setTarget({ kind: item.kind, item, action:"delete" })}><Trash2/></Button></div>}</div>}/>}
    </Card>
    <p className="text-xs leading-5 text-muted-foreground">Icons and tag colors are saved in this browser only.</p>
    <div className="fixed bottom-24 right-4 z-40 w-[min(360px,calc(100%-2rem))] lg:bottom-6"><Toast message={toast.message} onDismiss={toast.dismiss}/></div>
    {target && <EditDialog target={target} demo={demo} onClose={() => setTarget(null)} onSaved={(text, localOk) => {refreshed();toast.show({title:text, description:localOk ? undefined : "Saved, but your appearance preferences could not be stored.",tone:localOk ? "success" : "neutral"});setTarget(null);}}/>}
    <Link href="/settings" className={buttonVariants({variant:"ghost",size:"sm"})}>Settings</Link>
  </div>;
}

function EditDialog({ target, demo, onClose, onSaved }: { target: Target; demo: boolean; onClose: () => void; onSaved: (text: string, localOk: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; if (dialog && !dialog.open) dialog.showModal(); return () => { if (dialog?.open) dialog.close(); }; }, []);
  const submitted = useRef(false);
  const item = target.item;
  const pref = useAppearance(target.kind, item?.value.id ?? "new", demo);
  const serverColor = item?.kind === "category" ? item.value.color : undefined;
  const [name,setName] = useState(item?.value.name ?? "");
  const [notes,setNotes] = useState(item ? detail(item) ?? "" : "");
  const [appearance,setAppearance] = useState<Appearance>({icon:pref.icon,color:target.kind === "category" ? colorFromHex(serverColor ?? null) : pref.color});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const deleting = target.action === "delete";
  async function submit(event: FormEvent) {
    event.preventDefault(); if (submitted.current || demo) return;
    submitted.current = true; setBusy(true); setError("");
    try {
      if (deleting && item) {
        await deleteClassification(item.kind,item.value.id);
        onSaved(`${title(item.kind)} deleted`,writeAppearance(item.kind,item.value.id,demo,null));
      } else if (!deleting) {
        const saved = target.kind === "category" ? await saveCategory(categoryBody(name,notes,appearance.color,serverColor),item?.value.id) : await saveTag(tagBody(name,notes),item?.value.id);
        onSaved(`${title(target.kind)} ${item ? "updated" : "created"}`,writeAppearance(target.kind,saved.id,demo,appearance));
      }
    } catch (e) {setError(message(e));} finally {submitted.current = false;setBusy(false);}
  }
  return <dialog ref={ref} aria-labelledby="classification-dialog-title" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-5 text-foreground shadow-card sm:inset-0 sm:m-auto sm:w-[calc(100%_-_2rem)] sm:max-w-lg sm:rounded-xl sm:p-6">
    <form onSubmit={submit} className="space-y-5"><div className="flex items-start justify-between gap-3"><div><h2 id="classification-dialog-title" className="text-xl font-semibold tracking-tight">{deleting ? "Delete" : item ? "Edit" : "New"} {target.kind}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{deleting ? `Delete “${name}”? This may remove it from linked transactions. This cannot be undone.` : "Keep your financial records organized."}</p></div><Button variant="ghost" size="icon" disabled={busy} aria-label="Close" onClick={onClose}><X/></Button></div>
    {!deleting && <><label className="block space-y-2 text-sm font-medium">Name<Input value={name} onChange={e=>setName(e.target.value)} maxLength={255} required disabled={busy} placeholder={target.kind === "category" ? "e.g. Groceries" : "e.g. vacation"}/></label><label className="block space-y-2 text-sm font-medium">{target.kind === "category" ? "Notes" : "Description"}<textarea value={notes} onChange={e=>setNotes(e.target.value)} disabled={busy} rows={3} className="w-full rounded-md border border-input bg-card p-3 text-sm font-normal text-foreground"/></label><div className="rounded-lg border border-border p-4"><div className="flex items-center gap-3"><AppearanceChip kind={target.kind} id={item?.value.id ?? "new"} demo={demo} preview={appearance}/><div><p className="text-sm font-medium">Appearance</p><p className="text-xs text-muted-foreground">Preview</p></div></div><div className="mt-4 grid grid-cols-2 gap-3"><label className="space-y-1 text-xs font-medium">Color<Select value={appearance.color} onChange={e=>setAppearance(a=>({...a,color:e.target.value as Color}))} disabled={busy}>{Object.keys(colors).map(c=><option key={c} value={c}>{c}</option>)}</Select></label><label className="space-y-1 text-xs font-medium">Icon<Select value={appearance.icon} onChange={e=>setAppearance(a=>({...a,icon:e.target.value as IconName}))} disabled={busy}>{iconNames.map(i=><option key={i} value={i}>{i}</option>)}</Select></label></div></div></>}
    {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" variant={deleting ? "destructive" : "default"} disabled={busy}>{busy ? "Working…" : deleting ? `Delete ${target.kind}` : "Save"}</Button></div></form>
  </dialog>;
}
