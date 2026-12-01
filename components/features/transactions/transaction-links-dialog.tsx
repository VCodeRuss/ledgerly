"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { loadCompleteTransactionGroups } from "@/lib/firefly/transactions-api";
import { createTransactionLink, loadJournalLinks, loadLinkTypes, removeTransactionLink } from "@/lib/firefly/transaction-links-api";
import { journalSelection, relatedJournal, type JournalSelection, type TransactionLink } from "@/lib/firefly/transaction-links-model";
import { groupMutationRestriction } from "@/lib/firefly/transaction-status";
import type { TransactionRow } from "@/lib/firefly/transactions-model";
import { AccountValue } from "../accounts/shared";

export default function TransactionLinksDialog({entry,close}:{entry:TransactionRow;close:()=>void}) {
  const journal=entry.split.journalId!;
  const dialog=useRef<HTMLDialogElement>(null), title=useId(), lock=useRef(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[uncertain,setUncertain]=useState(false);
  const [search,setSearch]=useState(""),[targetId,setTargetId]=useState(""),[typeId,setTypeId]=useState(""),[direction,setDirection]=useState<"inward"|"outward">("inward"),[notes,setNotes]=useState(""),[confirm,setConfirm]=useState<string|null>(null);
  const data=useQuery({queryKey:["transaction-links-dialog",journal],queryFn:async({signal})=>{
    const [groups,types,links]=await Promise.all([loadCompleteTransactionGroups(signal),loadLinkTypes(signal),loadJournalLinks(journal,signal)]);
    return {groups,types,links};
  },staleTime:0,retry:false});
  useEffect(()=>{const el=dialog.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[]);
  function dismiss(){if(!lock.current)close();}
  const groups=data.data?.groups??[], types=data.data?.types??[], links=data.data?.links??[];
  const index=new Map(groups.flatMap(group=>group.splits.flatMap(split=>split.journalId?[[split.journalId,{group,split}] as const]:[])));
  const current=index.get(journal);
  const writable=!!current&&current.group.id===entry.group.id&&!groupMutationRestriction(current.group)&&!busy&&!uncertain&&!data.isFetching&&!data.isError;
  const candidates=[...index].filter(([id,{group,split}])=>group.id!==entry.group.id&&!groupMutationRestriction(group)&&!links.some(l=>relatedJournal(l,journal).other===id)&&(!search.trim()||`${split.description} ${group.title??""}`.toLowerCase().includes(search.trim().toLowerCase())));
  const shown=candidates.slice(0,50);
  const target=index.get(targetId),type=types.find(t=>t.id===typeId);
  function currentSelection():JournalSelection {
    if(!current||current.group.id!==entry.group.id)throw new Error("The entry changed.");
    return journalSelection(current.group,journal);
  }
  async function run(action:()=>Promise<void>,success:string) {
    if(lock.current||!writable)return;lock.current=true;setBusy(true);setMessage("");setConfirm(null);
    try{await action();const fresh=await data.refetch();if(fresh.isError)throw fresh.error;setMessage(success);setTargetId("");setNotes("");}
    catch(e){setMessage(userErrorMessage(e,"write"));setUncertain(true);}
    finally{lock.current=false;setBusy(false);}
  }
  async function refresh(){if(lock.current)return;const fresh=await data.refetch();if(!fresh.isError){setUncertain(false);setMessage("");setConfirm(null);}}
  function remove(link:TransactionLink){const related=index.get(relatedJournal(link,journal).other);if(!related||!related.split.journalId)return;const relatedId=related.split.journalId;void run(()=>removeTransactionLink(currentSelection(),journalSelection(related.group,relatedId),link),"Link removed.");}
  return <dialog ref={dialog} aria-labelledby={title} onCancel={e=>{e.preventDefault();dismiss();}} className="ledgerly-overlay fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-border bg-card p-5 text-foreground shadow-card">
    <header className="mb-4 flex items-start justify-between gap-3"><div><h2 id={title} className="text-xl font-semibold">Transaction links</h2><p className="mt-1 break-words text-sm text-muted-foreground">{entry.split.description}</p><AccountValue value={entry.split.amount} currency={entry.split.currency}/></div><Button variant="outline" onClick={dismiss} disabled={busy}>Close</Button></header>
    {data.isPending?<p role="status">Loading linked entries…</p>:data.isError?<div className="space-y-3"><p role="alert" className="text-sm text-destructive">{userErrorMessage(data.error)}</p><Button variant="outline" onClick={()=>void refresh()} disabled={busy||data.isFetching}>Retry</Button></div>:<div className="space-y-4">
      {!current&&<p role="alert" className="text-sm text-destructive">This entry is no longer in the complete list. Close and refresh the transaction list.</p>}
      {!!current&&groupMutationRestriction(current.group)&&<p className="text-sm text-muted-foreground">{groupMutationRestriction(current.group)}</p>}
      <section className="space-y-2" aria-label="Existing links"><h3 className="font-medium">Existing links</h3>{!links.length?<p className="text-sm text-muted-foreground">No links for this entry.</p>:links.map(link=>{const relationship=relatedJournal(link,journal);const other=index.get(relationship.other);const definition=types.find(t=>t.id===link.typeId);return <div key={link.id} className="space-y-2 rounded-lg border border-border p-3"><p className="text-sm text-muted-foreground">{definition?.[relationship.direction]??"Related entry"}</p><p className="break-words font-medium">{other?.split.description??`Journal ${relationship.other}`}</p>{other&&<AccountValue value={other.split.amount} currency={other.split.currency}/>} {link.notes&&<p className="break-words text-sm">{link.notes}</p>}{confirm===link.id?<div className="space-y-2"><p className="text-sm">Remove this relationship only? Neither transaction will be deleted.</p><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>setConfirm(null)}>Cancel</Button><Button variant="destructive" disabled={!writable||!other||!!groupMutationRestriction(other.group)} onClick={()=>remove(link)}>Confirm removal</Button></div></div>:<Button variant="outline" size="sm" disabled={!writable||!other||!!groupMutationRestriction(other.group)} onClick={()=>setConfirm(link.id)}>Remove link</Button>}</div>;})}</section>
      <form className="space-y-3 border-t border-border pt-4" onSubmit={e=>{e.preventDefault();if(!target||!type||!target.split.journalId)return;const targetJournal=target.split.journalId;void run(()=>createTransactionLink(currentSelection(),journalSelection(target.group,targetJournal),type,direction,notes),"Transaction linked.");}}>
        <h3 className="font-medium">Link another transaction</h3>
        <fieldset disabled={!writable} className="space-y-3"><label className="block space-y-1 text-sm"><span>Find an entry</span><Input aria-label="Find an entry" value={search} onChange={e=>{setSearch(e.target.value);setTargetId("");}} placeholder="Search descriptions"/></label>
          <label className="block space-y-1 text-sm"><span>Linked entry</span><Select aria-label="Linked entry" value={targetId} onChange={e=>setTargetId(e.target.value)} required><option value="">Choose an entry</option>{shown.map(([id,{group,split}])=><option key={id} value={id}>{split.description} · {split.date.slice(0,10)} · {split.amount} {split.currency.code??""}{group.splits.length>1?` · Split ${id}`:""}</option>)}</Select></label>
          {candidates.length>50&&<p className="text-xs text-muted-foreground">Showing 50 of {candidates.length} eligible entries. Search to narrow the list.</p>}
          <label className="block space-y-1 text-sm"><span>Relationship type</span><Select aria-label="Relationship type" value={typeId} onChange={e=>setTypeId(e.target.value)} required><option value="">Choose a relationship</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</Select></label>
          <label className="block space-y-1 text-sm"><span>Relationship direction from this entry</span><Select aria-label="Relationship direction" value={direction} onChange={e=>setDirection(e.target.value==="outward"?"outward":"inward")}><option value="inward">{type?.inward??"Inward"}</option><option value="outward">{type?.outward??"Outward"}</option></Select></label>
          {type&&target&&<p className="break-words text-sm text-muted-foreground">{entry.split.description} {type[direction]} {target.split.description}.</p>}
          <label className="block space-y-1 text-sm"><span>Link notes (optional)</span><Input aria-label="Link notes (optional)" value={notes} onChange={e=>setNotes(e.target.value)}/></label>
          <Button type="submit" disabled={!writable||!target||!type||!shown.some(([id])=>id===targetId)}>Create link</Button>
        </fieldset>
      </form>
      {busy&&<p role="status">Saving link…</p>}{message&&<p role={uncertain?"alert":"status"} className="text-sm">{message}</p>}{uncertain&&<Button variant="outline" onClick={()=>void refresh()} disabled={data.isFetching}>Refresh links before retrying</Button>}
    </div>}
  </dialog>;
}
