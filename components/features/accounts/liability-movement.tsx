"use client";
import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { localDay } from "@/lib/firefly/accounts-model";
import { actionsFor, liabilityActions, movementError, movementEndpoints, type LiabilityMovement, type LiabilityAction } from "@/lib/firefly/liability-movement";
import { loadLiabilityAssets, recordLiabilityMovement } from "@/lib/firefly/liability-api";
import type { Account } from "@/lib/firefly/mappers";

export function LiabilityMovementSheet({account,onSaved}:{account:Account;onSaved:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  const busyRef=useRef(false);
  const id=useId();
  const client=useQueryClient();
  const actions=actionsFor(account);
  const [open,setOpen]=useState(false);
  const [form,setForm]=useState<LiabilityMovement>({action:actions[0]??"borrow",assetId:"",amount:"",date:localDay(),description:""});
  const [busy,setBusy]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [message,setMessage]=useState("");
  const options=useQuery({queryKey:["liability-assets",account.id,account.currency.code,account.currency.decimalPlaces],queryFn:({signal})=>loadLiabilityAssets(account,signal),enabled:open,staleTime:0});
  const asset=options.data?.find(a=>a.id===form.assetId);
  const path=asset ? movementEndpoints(account,asset,form.action) : null;
  const set=<K extends keyof LiabilityMovement>(key:K,value:LiabilityMovement[K])=>setForm(old=>({...old,[key]:value}));
  function start(){setForm({action:actions[0]??"borrow",assetId:"",amount:"",date:localDay(),description:""});setMessage("");setUncertain(false);setOpen(true);ref.current?.showModal();}
  async function submit(){
    if (busyRef.current||uncertain) return;
    const error=movementError(account,asset,form);
    if(error){setMessage(error);return;}
    busyRef.current=true;setBusy(true);setMessage("");
    try {
      const result=await recordLiabilityMovement(account,form);
      if(result.status==="not-submitted"){setMessage(result.message);return;}
      // Do not expose a retry button for a potentially committed write.
      setUncertain(true);
      if(result.status==="unconfirmed")setMessage("The transaction could not be confirmed. Check this account’s transactions and Firefly III before recording another payment. Do not submit it again until you verify whether it exists.");
      await client.invalidateQueries();
      if(result.status==="confirmed"){ref.current?.close();onSaved();}
    } catch {
      setUncertain(true);setMessage("The transaction could not be confirmed. Check existing transactions before trying again.");
    } finally {busyRef.current=false;setBusy(false);}
  }
  if (!actions.length) return null;
  return <><Button onClick={start}><ArrowLeftRight/> Record movement</Button>
    <dialog ref={ref} aria-labelledby={`${id}-title`} onClose={()=>setOpen(false)} onCancel={e=>{if(busyRef.current)e.preventDefault();}} className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-6 text-foreground shadow-card sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-dvh sm:w-[480px] sm:rounded-none sm:border-y-0 sm:border-r-0">
      <header className="flex items-start justify-between gap-4"><div><h2 id={`${id}-title`} className="text-xl font-semibold">Record liability movement</h2><p className="mt-2 break-words text-sm text-muted-foreground">{account.name} · {account.currency.code}</p></div><Button variant="ghost" size="icon" aria-label="Close" disabled={busy} onClick={()=>ref.current?.close()}><X/></Button></header>
      <form noValidate className="mt-6 space-y-5" onSubmit={e=>{e.preventDefault();void submit();}}>
        <fieldset disabled={busy||uncertain} className="min-w-0 space-y-5">
          <label className="block space-y-1.5 text-sm font-medium"><span>Action</span><Select value={form.action} onChange={e=>set("action",e.target.value as LiabilityAction)}>{actions.map(action=><option key={action} value={action}>{liabilityActions[action]}</option>)}</Select></label>
          <label className="block space-y-1.5 text-sm font-medium"><span>Asset account</span><Select value={form.assetId} onChange={e=>set("assetId",e.target.value)} disabled={options.isPending||options.isError}><option value="">Choose account</option>{options.data?.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency.code}</option>)}</Select></label>
          {options.isPending&&<p role="status" className="text-sm text-muted-foreground">Loading accounts…</p>}
          {options.isError&&<Button variant="outline" onClick={()=>void options.refetch()}>Retry loading accounts</Button>}
          {options.data?.length===0&&<p className="text-sm text-muted-foreground">No active asset accounts in this currency. Cross-currency liability movements are not supported here yet.</p>}
          <label className="block space-y-1.5 text-sm font-medium"><span>Amount ({account.currency.code})</span><Input inputMode="decimal" placeholder="0.00" value={form.amount} onChange={e=>set("amount",e.target.value)}/></label>
          <label className="block space-y-1.5 text-sm font-medium"><span>Date</span><Input type="date" value={form.date} onChange={e=>set("date",e.target.value)}/></label>
          <label className="block space-y-1.5 text-sm font-medium"><span>Description</span><Input maxLength={1000} placeholder={liabilityActions[form.action]} value={form.description} onChange={e=>set("description",e.target.value)}/></label>
        </fieldset>
        {path&&<section className="space-y-2 rounded-lg border border-border bg-muted/30 p-4 text-sm"><h3 className="font-semibold">Movement details</h3><p className="break-words"><span className="text-muted-foreground">From: </span>{path.source.name}</p><p className="break-words"><span className="text-muted-foreground">To: </span>{path.destination.name}</p><p className="break-all"><span className="text-muted-foreground">Amount: </span>{form.amount||"—"} {account.currency.code}</p><p className="text-xs text-muted-foreground">Recorded as a {path.type} in Firefly III.</p></section>}
        <p className="text-xs leading-relaxed text-muted-foreground">Record principal only. Enter interest or fees separately. Firefly III may include these deposits and withdrawals in income and expense reports. Rules and webhooks are not applied to this guided movement.</p>
        {message&&<p role="alert" className="rounded-lg bg-destructive-surface p-3 text-sm text-destructive">{message}</p>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={busy} onClick={()=>ref.current?.close()}>{uncertain?"Close":"Cancel"}</Button><Button type="submit" disabled={busy||uncertain||options.isPending||options.isError||!asset}>{busy?"Recording…":liabilityActions[form.action]}</Button></footer>
      </form>
    </dialog></>;
}
