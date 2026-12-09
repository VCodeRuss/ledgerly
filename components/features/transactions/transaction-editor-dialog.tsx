"use client";

import { userErrorMessage } from "@/lib/ui/error-messages";
import { useEffect, useId, useRef, useState, type ReactNode, type FormEvent } from "react";
import { useQuery, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { Plus, X, Trash2, ArrowUpRight, ArrowDownLeft, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { referenceTextFields, referenceDateFields, referenceLabels } from "@/lib/firefly/transaction-references";
import { FormDisclosure } from "@/components/ui/form-disclosure";
import { accountGroup, isTransactionAsset, localDay } from "@/lib/firefly/accounts-model";
import { loadBudgets } from "@/lib/firefly/budgets-api";
import { loadSubscriptions } from "@/lib/firefly/subscriptions-api";
import { subscriptionRange } from "@/lib/firefly/subscriptions-model";
import { AUTO_SUBSCRIPTION } from "@/lib/firefly/subscription-link-model";
import { monthRange } from "@/lib/firefly/budgets-model";
import { AccountApiError } from "@/lib/firefly/accounts-api";
import { loadTransaction, loadTransactionOptions, changeTransaction } from "@/lib/firefly/transactions-api";
import { loadGoalChoices, loadTransactionGoalEvents } from "@/lib/firefly/goal-transfer-api";
import { eligibleGoal, goalTransferReadOnly, goalTransferUnavailable } from "@/lib/firefly/goal-transfer-model";
import { saveTransaction } from "@/lib/firefly/transaction-editor-api";
import { accountChoices, blankSplit, canEdit, cloneForm, editRestriction, EditorFieldError, editorSchema, formFromGroup, optimisticPages, previewGroup, type EditorForm, type TxKind } from "@/lib/firefly/transaction-editor-model";
import type { Transaction } from "@/lib/firefly/mappers";
import type { Page } from "@/lib/firefly/mappers/read";
import type { Filters } from "@/lib/firefly/transactions-model";

type Options=Awaited<ReturnType<typeof loadTransactionOptions>>;
type EditorTarget={id:string|null;clone?:string};
export type EditorDialogProps={target:EditorTarget;demo:boolean;close:()=>void;notify:(title:string,description?:string,warning?:boolean)=>void};
export default function TransactionEditorDialog({target,demo,close,notify}:EditorDialogProps){
  const options=useQuery({queryKey:["transaction-options"],queryFn:({signal})=>loadTransactionOptions(signal),enabled:!demo});
  return <EditorDialog target={target} demo={demo} options={options.data} optionsError={options.isError?options.error:null} retryOptions={()=>void options.refetch()} close={close} notify={notify}/>;
}
function EditorDialog({target,demo,options,optionsError,retryOptions,close,notify}:{target:EditorTarget;demo:boolean;options?:Options;optionsError:Error|null;retryOptions:()=>void;close:()=>void;notify:(title:string,description?:string,warning?:boolean)=>void}){
  const ref=useRef<HTMLDialogElement>(null);const busy=useRef(false);const title=useId();
  const query=useQuery({queryKey:["transaction-editor",target.id,target.clone??"edit"],queryFn:({signal})=>loadTransaction(target.id!,signal),enabled:!!target.id&&!demo,staleTime:0,refetchOnMount:"always",refetchOnWindowFocus:!target.clone,refetchOnReconnect:!target.clone});
  const transferGroup=query.data?.splits.some(s=>s.type==="transfer")?query.data:undefined;
  const goalEvents=useQuery({queryKey:["transaction-goal-events",target.id],queryFn:({signal})=>loadTransactionGoalEvents(transferGroup!,signal),enabled:!!transferGroup&&!demo,staleTime:0});
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();const frame=requestAnimationFrame(()=>dialog?.querySelector<HTMLInputElement>("[data-quick-amount]")?.focus());return()=>{cancelAnimationFrame(frame);if(dialog?.open)dialog.close();};},[]);
  let cloned:EditorForm|undefined;let cloneError="";
  if(target.clone&&options&&query.data&&!query.isError){try{if(query.data.id!==target.id)throw new Error("Unexpected transaction identity.");cloned=cloneForm(query.data,options.accounts,options.currencies);}catch{cloneError="This transaction cannot be cloned with the currently available accounts and currencies.";}}
  function dismiss(){if(!busy.current){ref.current?.close();close();}}
  return <dialog ref={ref} aria-labelledby={title} aria-describedby={`${title}-description`} onCancel={e=>{e.preventDefault();dismiss();}} className="ledgerly-overlay ledgerly-editor fixed inset-x-0 bottom-0 top-auto m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-5 text-foreground shadow-card sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-dvh sm:w-[520px] sm:rounded-none sm:border-y-0 sm:border-r-0 sm:p-6">
    <header className="mb-5 flex items-start justify-between gap-3"><div><h2 id={title} className="text-xl font-semibold tracking-tight">{target.clone?"Clone transaction":target.id?"Edit transaction":"Add transaction"}</h2><p id={`${title}-description`} className="mt-1 text-sm leading-5 text-muted-foreground">{target.clone?"Review a new draft with today’s date. References, budget, subscription, links and goal allocations are not copied. Rules and webhooks are skipped.":target.id?"Update transaction details.":"Record a movement of money."}</p></div><Button size="icon" variant="ghost" aria-label="Close transaction editor" onClick={dismiss}><X/></Button></header>
    {demo?<p role="status" className="rounded-lg bg-muted p-4 text-sm">Demo mode is read-only. Connect to Firefly III to save transactions.</p>:optionsError?<div role="alert" className="space-y-3 text-sm text-destructive">Could not load accounts or categories. {userErrorMessage(optionsError)}<Button variant="outline" onClick={retryOptions}>Retry</Button></div>:target.id&&query.isError?<div role="alert" className="space-y-3 text-sm text-destructive">{userErrorMessage(query.error)}<Button variant="outline" onClick={()=>void query.refetch()}>Retry</Button></div>:!options||(target.id&&(query.isPending))?<div role="status" className="space-y-3" aria-label="Loading transaction editor">{[1,2,3,4].map(i=><div key={i} className="h-11 animate-pulse rounded-md bg-muted motion-reduce:animate-none"/>)}</div>:transferGroup&&goalEvents.isPending?<p role="status" className="text-sm">Checking goal associations…</p>:transferGroup&&goalEvents.isError?<div role="alert" className="space-y-3 text-sm text-destructive">{goalTransferUnavailable}<Button variant="outline" onClick={()=>void goalEvents.refetch()}>Retry</Button></div>:transferGroup&&goalEvents.data?.length?<section className="space-y-3"><p role="status" className="text-sm">{goalTransferReadOnly}</p><h3 className="text-sm font-medium">Savings goal events</h3>{goalEvents.data.map(event=><div key={event.id} className="rounded-lg border border-border p-3 text-sm"><p>{event.amount} {event.currency}</p><p className="text-xs text-muted-foreground">Journal #{event.journalId} · Allocation event #{event.id}</p></div>)}</section>:target.clone&&cloneError?<p role="alert" className="text-sm text-muted-foreground">{cloneError}</p>:target.id&&(!query.data||!canEdit(query.data,options.accounts))?<p role="alert" className="text-sm text-muted-foreground">{query.data ? editRestriction(query.data,options.accounts) : "This transaction is unavailable."} Review it in Firefly III.</p>:<EditorFormView options={options} original={target.id&&!target.clone?query.data:undefined} cloned={cloned} busyRef={busy} close={dismiss} notify={notify}/>}
  </dialog>;
}
function Field({label,children,error}:{label:string;children:ReactNode;error?:string}){return <label className="block min-w-0 space-y-1.5"><span className="block text-xs font-medium text-muted-foreground">{label}</span>{children}{error&&<span role="alert" className="block text-xs text-destructive">{error}</span>}</label>;}
function EditorFormView({options,original,cloned,busyRef,close,notify}:{options:Options;original?:Transaction;cloned?:EditorForm;busyRef:{current:boolean};close:()=>void;notify:(title:string,description?:string,warning?:boolean)=>void}){
  const qc=useQueryClient();const accounts=accountChoices(options.accounts,original);const assets=accounts.filter(a=>isTransactionAsset(a.type));
  const range=monthRange(localDay().slice(0,7));
  const budgetOptions=useQuery({queryKey:["budgets",range.start,range.end],queryFn:({signal})=>loadBudgets(range,signal)});
  const defaultAsset=assets.find(a=>a.active!==false&&a.role==="defaultAsset")?.id??assets.find(a=>a.active!==false)?.id??"";
  const form=useForm<EditorForm>({defaultValues:cloned??(original?formFromGroup(original):{type:"withdrawal",title:"",splits:[blankSplit(defaultAsset)]})});
  const {fields,append,remove}=useFieldArray({control:form.control,name:"splits"});
  const values=useWatch({control:form.control}) as EditorForm;
  const goalOptions=useQuery({queryKey:["transaction-goal-choices"],queryFn:({signal})=>loadGoalChoices(signal),enabled:!original&&values.type==="transfer"});
  const billRange=subscriptionRange(localDay());
  const billOptions=useQuery({queryKey:["subscriptions",billRange.start,billRange.end],queryFn:({signal})=>loadSubscriptions(billRange,signal),enabled:values.type==="withdrawal"});
  const [busy,setBusy]=useState(false);const [confirmDelete,setConfirmDelete]=useState(false);const [errors,setErrors]=useState<Record<string,string>>({});const [general,setGeneral]=useState("");
  const first=useRef<HTMLInputElement|null>(null);const more=useRef(false);const errorSummary=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(general||Object.keys(errors).length)errorSummary.current?.focus();},[errors,general]);
  useEffect(()=>{first.current?.focus();},[]);
  const fieldError=(i:number,k:string)=>errors[`splits.${i}.${k}`]??errors[`transactions.${i}.${({assetId:values.type==="deposit"?"destination_id":"source_id",counterparty:values.type==="deposit"?"source_name":values.type==="transfer"?"destination_id":"destination_name",category:"category_name",budgetId:"budget_id",subscriptionId:"bill_id",foreignAmount:"foreign_amount",foreignCode:"foreign_currency_code"} as Record<string,string>)[k]??k}`]??(k==="counterparty"?errors[`transactions.${i}.${values.type==="deposit"?"source_id":"destination_id"}`]:undefined)??(k==="tags"?Object.entries(errors).find(([key])=>key.startsWith(`splits.${i}.tags.`)||key.startsWith(`transactions.${i}.tags.`))?.[1]:undefined);
  function resetErrors(){setErrors({});setGeneral("");}
  function changeKind(type:TxKind){if(original||busy)return;form.setValue("type",type);form.setValue("goalId","");values.splits.forEach((_,i)=>{form.setValue(`splits.${i}.counterparty`,"");form.setValue(`splits.${i}.cashPeer`,false);form.setValue(`splits.${i}.foreignAmount`,"");form.setValue(`splits.${i}.foreignCode`,"");form.setValue(`splits.${i}.budgetId`,"");form.setValue(`splits.${i}.subscriptionId`,AUTO_SUBSCRIPTION);});resetErrors();}
  async function mutate(v:EditorForm|null,again=false){
    if(busyRef.current)return;resetErrors();busyRef.current=true;setBusy(true);
    const txId=original?.id??`pending-${crypto.randomUUID()}`;
    const key=["transactions","list"];
    let warning:string|void=undefined;
    let snapshots: [QueryKey, InfiniteData<Page<Transaction>,number> | undefined][] = [];
    try{
      const preview=v?previewGroup(v,accounts,options.categories,txId,original,options.currencies):null;
      await qc.cancelQueries({queryKey:key});snapshots=qc.getQueriesData<InfiniteData<Page<Transaction>,number>>({queryKey:key});
      for(const [queryKey,data] of snapshots){if(!data)continue;const filters=queryKey[2] as Filters;qc.setQueryData(queryKey,{...data,pages:optimisticPages(data.pages,filters,txId,preview,!!original)});}
      if(v)warning=await saveTransaction(v,accounts,original,options.currencies,!!cloned);else if(original)await changeTransaction(original.id,{kind:"delete"});else throw new Error("No transaction to delete.");
    }catch(e){
      for(const [queryKey,data] of snapshots)if(data)qc.setQueryData(queryKey,data);
      if(e instanceof EditorFieldError)setErrors({[e.path]:e.message});
      else if(e instanceof AccountApiError){setErrors(Object.fromEntries(Object.keys(e.fields).map(key=>[key,userErrorMessage({status:422})])));setGeneral(userErrorMessage(e,"write"));}
      else setGeneral(userErrorMessage(e,"write"));
      if(snapshots.length)void qc.invalidateQueries();busyRef.current=false;setBusy(false);return;
    }
    // Refresh balances, budgets, options, list membership and account activity from the server.
    await qc.invalidateQueries();busyRef.current=false;setBusy(false);
    if(warning){notify("Saved — verify transaction",warning,true);close();return;}
    notify(v?(original?"Transaction updated":"Transaction saved"):"Transaction deleted");
    if(again&&v&&!original&&!cloned){form.reset({type:v.type,title:"",splits:[blankSplit(v.splits[0].assetId,v.splits[0].date)]});first.current?.focus();}else close();
  }
  function submit(v:EditorForm){const again=more.current;more.current=false;const parsed=editorSchema.safeParse(v);resetErrors();if(!parsed.success){setErrors(Object.fromEntries(parsed.error.issues.map(x=>[x.path.join("."),x.message])));return;}void mutate(parsed.data,again);}
  function onSubmit(e:FormEvent<HTMLFormElement>){void form.handleSubmit(submit)(e);}
  const kindLabels=[{type:"withdrawal",label:"Expense",Icon:ArrowUpRight},{type:"deposit",label:"Income",Icon:ArrowDownLeft},{type:"transfer",label:"Transfer",Icon:ArrowLeftRight}] as const;
  return <form autoComplete="off" noValidate onSubmit={onSubmit} onKeyDown={e=>{if(e.defaultPrevented)return;if(e.key==="Enter"&&e.shiftKey&&!original&&!cloned&&e.target instanceof HTMLInputElement&&e.target.type!=="date"&&e.target.dataset.tagInput!=="true"){e.preventDefault();more.current=true;void form.handleSubmit(submit)();}else if(e.key==="Enter"&&e.target instanceof HTMLInputElement&&e.target.type!=="date"&&e.target.dataset.tagInput!=="true"){e.preventDefault();more.current=false;void form.handleSubmit(submit)();}}} className="space-y-5">
    <fieldset disabled={busy} className="space-y-4 min-w-0">
      <div role="group" aria-label="Transaction type" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">{kindLabels.map(({type,label,Icon})=><Button key={type} variant={values.type===type?"default":"ghost"} size="sm" aria-pressed={values.type===type} disabled={!!original&&values.type!==type} onClick={()=>changeKind(type)} className="min-w-0 px-2"><Icon/>{label}</Button>)}</div>
      {fields.length>1&&<Field label="Split group title" error={errors.title??errors.group_title}><Input {...form.register("title")} placeholder="e.g. Weekly shopping"/></Field>}
      {fields.map((f,i)=>{const s=values.splits?.[i]??f;const asset=assets.find(a=>a.id===s.assetId);const destination=assets.find(a=>a.id===s.counterparty);const foreign=values.type==="transfer"?(destination?.currency.code&&destination.currency.code!==asset?.currency.code?destination.currency.code:null):s.foreignCode;const savedForeign=original?.splits[i].foreignCurrency.code;
        const reg=form.register(`splits.${i}.amount`);return <section key={f.id} className="space-y-3 rounded-xl border border-border p-4">{fields.length>1&&<div className="flex items-center justify-between"><h3 className="text-sm font-medium">Split {i+1}</h3>{!original&&<Button variant="ghost" size="icon" aria-label={`Remove split ${i+1}`} onClick={()=>remove(i)}><X/></Button>}</div>}
          <Field label={`${values.type==="transfer"?"Amount sent":"Amount"} · ${asset?.currency.code??"select account"}`} error={fieldError(i,"amount")}><Input inputMode="decimal" placeholder="0.00" aria-invalid={!!fieldError(i,"amount")} className="!h-16 !text-[40px] font-light tabular-nums" data-quick-amount={i===0?"true":undefined} {...reg} ref={node=>{reg.ref(node);if(i===0)first.current=node;}}/></Field>
          <Field label="Description" error={fieldError(i,"description")}><Input autoComplete="off" placeholder="e.g. Lunch" {...form.register(`splits.${i}.description`)}/></Field>
          <NamePicker label="Category" placeholder="Uncategorized" newLabel="New category" value={s.category} options={options.categories.map(c=>c.name)} onChange={value=>form.setValue(`splits.${i}.category`,value)} error={fieldError(i,"category")}/>
          <Field label={values.type==="deposit"?"Receiving account":values.type==="transfer"?"From account":"Paid from"} error={fieldError(i,"assetId")}><Select value={s.assetId} onChange={e=>{const id=e.target.value;const next=assets.find(a=>a.id===id);if(values.type==="withdrawal"&&!original&&next?.currency.code!==asset?.currency.code)form.setValue(`splits.${i}.subscriptionId`,AUTO_SUBSCRIPTION);if(values.type!=="transfer"&&!original&&next?.currency.code!==asset?.currency.code&&s.foreignCode){form.setValue(`splits.${i}.foreignCode`,"");form.setValue(`splits.${i}.foreignAmount`,"");form.setValue(`splits.${i}.amount`,"");}if(values.type==="transfer"&&!original){if(next?.currency.code!==asset?.currency.code){form.setValue(`splits.${i}.amount`,"");form.setValue(`splits.${i}.foreignAmount`,"");}if(id===s.counterparty){form.setValue(`splits.${i}.counterparty`,"");form.setValue(`splits.${i}.foreignAmount`,"");}}form.setValue(`splits.${i}.assetId`,id);resetErrors();}}><option value="">Select account</option>{assets.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency.code}</option>)}</Select></Field>
          {values.type==="transfer"?<Field label="To account" error={fieldError(i,"counterparty")}><Select value={s.counterparty} onChange={e=>{const id=e.target.value;const next=assets.find(a=>a.id===id);if(!original&&next?.currency.code!==destination?.currency.code)form.setValue(`splits.${i}.foreignAmount`,"");form.setValue(`splits.${i}.counterparty`,id);resetErrors();}}><option value="">Select destination</option>{assets.filter(a=>a.id!==s.assetId).map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency.code}</option>)}</Select></Field>:<NamePicker key={values.type} label={values.type==="deposit"?"Payer":"Payee"} placeholder={values.type==="deposit"?"Select payer":"Select payee"} cashSelected={s.cashPeer===true} onCashChange={value=>form.setValue(`splits.${i}.cashPeer`,value)} newLabel={values.type==="deposit"?"New payer":"New payee"} value={s.counterparty} options={accounts.filter(a=>accountGroup(a.type)===(values.type==="deposit"?"revenue":"expense")).map(a=>a.name)} onChange={value=>form.setValue(`splits.${i}.counterparty`,value)} error={fieldError(i,"counterparty")}/>}
          {values.type==="transfer"&&foreign&&<Field label={`${values.type==="transfer"?"Amount received":"Original amount"} (${foreign})`} error={fieldError(i,"foreignAmount")}><Input inputMode="decimal" placeholder="0.00" aria-invalid={!!fieldError(i,"foreignAmount")} className="!h-14 !text-3xl font-light tabular-nums" {...form.register(`splits.${i}.foreignAmount`)}/>{values.type==="transfer"&&<span className="block text-xs text-muted-foreground">Enter the exact amount credited to the destination account. No exchange rate is assumed.</span>}</Field>}
          {!original&&i===0&&values.type==="transfer"&&(fields.length===1||!!values.goalId)&&<Field label="Savings goal (optional)" error={errors.goalId??errors["transactions.0.piggy_bank_id"]}><Select aria-label="Savings goal" value={values.goalId??""} onChange={e=>{form.setValue("goalId",e.target.value);resetErrors();}}><option value="">No goal</option>{values.goalId&&!goalOptions.data?.some(g=>g.id===values.goalId&&fields.length===1&&eligibleGoal(g,asset,destination))&&<option value={values.goalId}>Previously selected goal (choose No goal or restore eligible accounts)</option>}{fields.length===1&&goalOptions.data?.filter(g=>eligibleGoal(g,asset,destination)).map(g=><option key={g.id} value={g.id}>{g.name} · {g.currency.code}</option>)}</Select>{goalOptions.isPending&&<span className="block text-xs text-muted-foreground">Loading goals…</span>}{goalOptions.isError&&<span className="block text-xs text-destructive">Goal choices unavailable. <Button size="sm" variant="ghost" onClick={()=>void goalOptions.refetch()}>Retry</Button></span>}<span className="block text-xs text-muted-foreground">Single same-currency transfers to an active goal&apos;s sole linked account only. Goal-linked transfers are read-only after saving. Selecting a goal skips rules and webhooks for this transfer.</span></Field>}
          {values.type==="withdrawal"&&<Field label="Budget (optional)" error={fieldError(i,"budgetId")}><Select value={s.budgetId??""} disabled={budgetOptions.isPending||budgetOptions.isError} onChange={e=>form.setValue(`splits.${i}.budgetId`,e.target.value)}><option value="">No budget</option>{s.budgetId&&!budgetOptions.data?.some(b=>b.id===s.budgetId)&&<option value={s.budgetId}>{original?.splits[i].budget.name??"Existing budget (name unavailable)"}</option>}{budgetOptions.data?.filter(b=>b.active!==false||b.id===s.budgetId).map(b=><option key={b.id} value={b.id}>{b.name}{b.active===false?" (inactive)":""}</option>)}</Select>{budgetOptions.isPending&&<span className="text-xs text-muted-foreground">Loading budgets…</span>}{budgetOptions.isError&&<span className="text-xs text-destructive">Budget options unavailable. Existing assignment is unchanged. <Button size="sm" variant="ghost" onClick={()=>void budgetOptions.refetch()}>Retry</Button></span>}</Field>}
          {values.type!=="transfer"&&<FormDisclosure label={foreign?`Foreign currency · ${foreign}`:"Foreign currency (optional)"} revealError={fieldError(i,"foreignCode")||fieldError(i,"foreignAmount")?errors:undefined}>
            <Field label="Original currency" error={fieldError(i,"foreignCode")}><Select value={s.foreignCode} disabled={!!savedForeign||!asset?.currency.code} aria-invalid={!!fieldError(i,"foreignCode")} onChange={e=>{form.setValue(`splits.${i}.foreignCode`,e.target.value);form.setValue(`splits.${i}.foreignAmount`,"");resetErrors();}}><option value="">No foreign amount</option>{savedForeign?<option value={savedForeign}>{savedForeign} (saved)</option>:options.currencies.filter(c=>c.enabled===true&&c.code!==asset?.currency.code&&c.decimalPlaces===2&&asset?.currency.decimalPlaces===2).map(c=><option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</Select></Field>
            {foreign&&<Field label={`Original amount (${foreign})`} error={fieldError(i,"foreignAmount")}><Input inputMode="decimal" placeholder="0.00" aria-invalid={!!fieldError(i,"foreignAmount")} {...form.register(`splits.${i}.foreignAmount`)}/></Field>}
            <p className="text-xs text-muted-foreground">Enter both amounts exactly. Only the account-currency amount affects the balance. No exchange rate is assumed.</p>
            {savedForeign&&<p className="text-xs text-muted-foreground">A saved original currency cannot be changed or removed here.</p>}
            {!savedForeign&&asset?.currency.decimalPlaces!==2&&<p className="text-xs text-muted-foreground">New foreign amounts currently require two-decimal currencies.</p>}
          </FormDisclosure>}
          {values.type==="withdrawal"&&<Field label="Subscription (optional)" error={fieldError(i,"subscriptionId")}><Select value={s.subscriptionId} aria-invalid={!!fieldError(i,"subscriptionId")} disabled={billOptions.isPending||billOptions.isError} onChange={e=>{form.setValue(`splits.${i}.subscriptionId`,e.target.value);resetErrors();}}>{!original&&<option value={AUTO_SUBSCRIPTION}>Automatic (Firefly III rules)</option>}<option value="">No subscription</option>{s.subscriptionId&&s.subscriptionId!==AUTO_SUBSCRIPTION&&!billOptions.data?.some(b=>b.id===s.subscriptionId&&b.currency.code===asset?.currency.code)&&<option value={s.subscriptionId}>{original?.splits[i].subscription.id===s.subscriptionId?original?.splits[i].subscription.name??"Existing subscription (name unavailable)":"Existing subscription (name unavailable)"} (existing selection)</option>}{billOptions.data?.filter(b=>b.currency.code===asset?.currency.code).map(b=><option key={b.id} value={b.id}>{b.name} · {b.currency.code}{b.active===false?" (inactive)":""}</option>)}</Select>{billOptions.isPending&&<span className="block text-xs text-muted-foreground">Loading subscriptions…</span>}{billOptions.isError&&<span className="block text-xs text-destructive">Subscription options unavailable. Existing selection is preserved. <Button size="sm" variant="ghost" onClick={()=>void billOptions.refetch()}>Retry</Button></span>}{!original&&s.subscriptionId!==AUTO_SUBSCRIPTION&&<span className="block text-xs text-muted-foreground">Choosing a subscription manually skips automatic rules for the entire new transaction. For split transactions, choose a subscription or No subscription for each split.</span>}{original&&<span className="block text-xs text-muted-foreground">Change or remove the payment link without creating another expense.</span>}</Field>}
          <Field label="Date" error={fieldError(i,"date")}><Input type="date" {...form.register(`splits.${i}.date`)}/></Field>
          <FormDisclosure label={<>Tags and notes {s.tags.length?`· ${s.tags.length} tags`:""}</>} revealError={fieldError(i,"tags")||fieldError(i,"notes")?errors:undefined}><TagField tags={s.tags} options={options.tags.map(t=>t.name)} onChange={tags=>form.setValue(`splits.${i}.tags`,tags)} error={fieldError(i,"tags")}/><Field label="Notes" error={fieldError(i,"notes")}><textarea aria-label="Notes" aria-invalid={!!fieldError(i,"notes")} className="min-h-20 w-full rounded-md border border-input bg-card p-3 text-sm" {...form.register(`splits.${i}.notes`)}/></Field></FormDisclosure>
          <FormDisclosure label="References" revealError={referenceTextFields.some(key=>fieldError(i,key))?errors:undefined}>
            {referenceTextFields.map(key=><Field key={key} label={referenceLabels[key]} error={fieldError(i,key)}><Input type="text" inputMode={key==="external_url"?"url":undefined} autoComplete="off" aria-invalid={!!fieldError(i,key)} placeholder={key==="external_url"?"https://":undefined} {...form.register(`splits.${i}.${key}`)}/></Field>)}
          </FormDisclosure>
          <FormDisclosure label="Additional dates" revealError={referenceDateFields.some(key=>fieldError(i,key))?errors:undefined}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{referenceDateFields.map(key=><Field key={key} label={referenceLabels[key]} error={fieldError(i,key)}><Input type="date" aria-invalid={!!fieldError(i,key)} {...form.register(`splits.${i}.${key}`)}/></Field>)}</div>
            <p className="text-xs text-muted-foreground">Optional dates for this entry. They do not change the transaction date.</p>
          </FormDisclosure>
        </section>;})}
      {!original&&<Button variant="outline" className="w-full" disabled={fields.length>=50} onClick={()=>append({...blankSplit(values.splits[0]?.assetId,values.splits[0]?.date),counterparty:values.splits[0]?.counterparty??"",cashPeer:values.splits[0]?.cashPeer??false})}><Plus/> Add split</Button>}
    </fieldset>
    {(general||Object.keys(errors).length>0)&&<div ref={errorSummary} tabIndex={-1} data-editor-errors role="alert" className="space-y-1 rounded-lg bg-destructive-surface p-3 text-xs text-destructive"><p className="font-medium">{general||"Check the fields above."}</p>{[...new Set(Object.values(errors))].map(message=><p key={message}>{message}</p>)}</div>}
    <div className="sticky bottom-0 z-10 space-y-2 border-t border-border bg-card pt-3 pb-2">
      <div className="flex flex-wrap gap-2"><Button type="submit" className="flex-1" disabled={busy||!assets.length} onClick={()=>{more.current=false;}}>{busy?"Saving…":original?"Save changes":"Save transaction"}</Button>{!original&&!cloned&&<Button variant="outline" disabled={busy||!assets.length} onClick={()=>{more.current=true;void form.handleSubmit(submit)();}}>Save & add another</Button>}</div>
      {!original&&<p className="text-xs text-muted-foreground">Enter to save · Shift+Enter to save and add another</p>}
      {original&&!confirmDelete&&<Button variant="ghost" className="text-destructive" disabled={busy} onClick={()=>setConfirmDelete(true)}><Trash2/> Delete transaction</Button>}
      {original&&confirmDelete&&<div className="space-y-2 rounded-lg bg-destructive-surface p-3"><p className="text-sm text-destructive">Permanently delete this entire transaction group, including every split? Firefly III cannot undo it.</p><div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={()=>setConfirmDelete(false)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={()=>void mutate(null)}>Confirm delete</Button></div></div>}
    </div>
  </form>;
}
// Explicit selection replaces browser datalists. Names are still submitted unchanged.
// A prefix keeps real names (including "new") distinct from control values.
function NamePicker({label,placeholder,newLabel,value,options,onChange,error,cashSelected,onCashChange}:{label:string;placeholder:string;newLabel:string;value:string;options:string[];onChange:(value:string)=>void;error?:string;cashSelected?:boolean;onCashChange?:(value:boolean)=>void}){
  const [custom,setCustom]=useState(false);
  const names=[...new Set([...options.filter(Boolean),...(!custom&&value?[value]:[])])].sort((a,b)=>a.localeCompare(b));
  return <div className="space-y-2">
    <Field label={label} error={error}>
      <Select value={cashSelected?"cash":custom?"new":value?`name:${value}`:""} aria-invalid={!!error} onChange={e=>{
        const choice=e.target.value;
        setCustom(choice==="new");
        onCashChange?.(choice==="cash");
        onChange(choice.startsWith("name:")?choice.slice(5):"");
      }}>
        <option value="">{placeholder}</option>
        {onCashChange&&<option value="cash">Cash account (no {label.toLowerCase()})</option>}
        {names.map(name=><option key={name} value={`name:${name}`}>{name}</option>)}
        <option value="new">+ {newLabel}…</option>
      </Select>
    </Field>
    {custom&&!cashSelected&&<Field label={`${newLabel} name`}><Input autoComplete="off" maxLength={255} value={value} onChange={e=>onChange(e.target.value)} placeholder={`Enter ${newLabel.toLowerCase()} name`}/></Field>}
  </div>;
}
function TagField({tags,options,onChange,error}:{tags:string[];options:string[];onChange:(tags:string[])=>void;error?:string}){
  const [value,setValue]=useState("");
  const [custom,setCustom]=useState(false);
  const names=[...new Set(options.filter(t=>t&&!tags.includes(t)))].sort((a,b)=>a.localeCompare(b));
  function add(){const name=value.trim();if(name){onChange([...new Set([...tags,name])]);setValue("");setCustom(false);}}
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-1">{tags.map(t=><Button key={t} size="sm" variant="outline" className="!min-h-8" aria-label={`Remove tag ${t}`} onClick={()=>onChange(tags.filter(x=>x!==t))}>{t}<X/></Button>)}</div>
    <Field label="Tag" error={error}>
      <Select value={custom?"new":names.includes(value)?`name:${value}`:""} onChange={e=>{
        const choice=e.target.value;
        setCustom(choice==="new");
        setValue(choice.startsWith("name:")?choice.slice(5):"");
      }}>
        <option value="">Select tag</option>
        {names.map(name=><option key={name} value={`name:${name}`}>{name}</option>)}
        <option value="new">+ New tag…</option>
      </Select>
    </Field>
    {custom&&<Field label="New tag name"><Input autoComplete="off" maxLength={255} data-tag-input="true" value={value} onChange={e=>setValue(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();add();}}} placeholder="Enter tag name"/></Field>}
    <Button variant="outline" className="w-full" disabled={!value.trim()||(!custom&&!names.includes(value))} onClick={add}><Plus/> Add tag</Button>
  </div>;
}
