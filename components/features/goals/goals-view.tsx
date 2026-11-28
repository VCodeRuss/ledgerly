"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import {useDateLabels} from "@/lib/shell/display-context";
import {useEffect,useId,useRef,useState,type FormEvent,type ReactNode} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {Target,Plus,Minus,RefreshCw,X,ChevronLeft,ChevronRight,Pencil,Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Card} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Input} from "@/components/ui/input";
import {Select} from "@/components/ui/select";
import {Skeleton} from "@/components/ui/skeleton";
import {EmptyState} from "@/components/ui/empty-state";
import {Toast,useToast} from "@/components/ui/toast";
import {AccountValue,ErrorCard} from "../accounts/shared";
import {localDay} from "@/lib/firefly/accounts-model";
import {loadGoals,loadGoalAccounts,createGoal,adjustGoal,editGoal,deleteGoal} from "@/lib/firefly/goals-api";
import {progress,projectedDate,allocations} from "@/lib/firefly/goals-model";
import {compareDecimal} from "@/lib/money/decimal";
import type {Account,SavingsGoal} from "@/lib/firefly/mappers";

type AllocationEdit={kind:"create"}|{kind:"add"|"remove";goal:SavingsGoal};
type ManagementEdit={kind:"edit";goal:SavingsGoal}|{kind:"delete";goal:SavingsGoal};
type Edit=AllocationEdit|ManagementEdit;
function Loading(){return <div aria-busy="true" aria-label="Loading goals" className="grid gap-4 lg:grid-cols-2">{[0,1].map(i=><Card className="space-y-4" key={i}><Skeleton className="h-5 w-40"/><Skeleton className="h-10 w-48"/><Skeleton className="h-2 w-full"/><Skeleton className="h-5 w-32"/></Card>)}</div>;}
function GoalCard({goal,today,demo,open}:{goal:SavingsGoal;today:string;demo:boolean;open:(edit:Edit)=>void}) {
  const {dateLabel:dayLabel}=useDateLabels();
  const pct=progress(goal), projected=projectedDate(goal,today);
  const completed=goal.currentAmount!==null&&goal.targetAmount!==null&&compareDecimal(goal.targetAmount,"0")>0&&compareDecimal(goal.currentAmount,goal.targetAmount)>=0;
  const late=!!goal.targetDate&&goal.targetDate.slice(0,10)<today&&!completed;
  let editable=false;try{allocations(goal);editable=!!goal.currency.code&&goal.currency.decimalPlaces!==null;}catch{/* missing allocations are read-only */}
  return <Card className="flex min-w-0 flex-col gap-5"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><Target size={20} aria-hidden="true"/></span><div className="min-w-0"><h2 className="break-words font-semibold">{goal.name}</h2><p className="text-xs text-muted-foreground">{goal.currency.code??"Currency unavailable"}</p></div></div>{completed?<Badge tone="success">Completed</Badge>:late?<Badge tone="warning">Past target date</Badge>:<Badge>In progress</Badge>}</div>
    <div><p className="text-sm text-muted-foreground">Saved so far</p><div className="mt-1 flex flex-wrap items-baseline gap-2"><AccountValue value={goal.currentAmount} currency={goal.currency} size="hero"/><span className="text-sm text-muted-foreground">of <AccountValue value={goal.targetAmount} currency={goal.currency}/></span></div></div>
    {pct!==null?<div><div role="progressbar" aria-label={`${goal.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(pct)} className="h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${completed?"bg-success":"bg-primary"}`} style={{width:`${pct}%`}}/></div><div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground"><span>{pct}% saved</span><span>Remaining: <AccountValue value={goal.leftToSave} currency={goal.currency}/></span></div></div>:<p className="text-sm text-muted-foreground">No positive target amount available.</p>}
    <dl className="grid grid-cols-2 gap-3 border-y border-border py-4 text-sm"><div><dt className="text-xs text-muted-foreground">Target date</dt><dd className="mt-1 font-medium">{dayLabel(goal.targetDate)}</dd></div><div><dt className="text-xs text-muted-foreground">Projected completion</dt><dd className="mt-1 font-medium">{completed?"Target reached":projected?dayLabel(projected):"Not enough data"}</dd></div><div className="col-span-2"><dt className="text-xs text-muted-foreground">Monthly amount to reach target</dt><dd className="mt-1"><AccountValue value={goal.savePerMonth} currency={goal.currency}/></dd></div></dl>
    <div><h3 className="mb-2 text-xs font-medium text-muted-foreground">Linked account allocations</h3>{goal.accounts?.length?goal.accounts.map((a,i)=><div key={a.id??i} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm"><span className="min-w-0 break-words">{a.name??"Unnamed account"}</span><AccountValue value={a.currentAmount} currency={goal.currency}/></div>):<p className="text-sm text-muted-foreground">No linked accounts available.</p>}</div>
    <div className="flex flex-wrap gap-2 border-t border-border pt-3"><Button size="sm" variant="ghost" disabled={demo||goal.currentAmount===null||goal.currency.decimalPlaces===null} onClick={()=>open({kind:"edit",goal})}><Pencil/> Edit goal</Button><Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={demo} onClick={()=>open({kind:"delete",goal})}><Trash2/> Delete</Button></div>
    <div className="mt-auto grid grid-cols-2 gap-2"><Button variant="outline" disabled={demo||!editable} onClick={()=>open({kind:"remove",goal})}><Minus/> Remove money</Button><Button disabled={demo||!editable||completed} onClick={()=>open({kind:"add",goal})}><Plus/> Add money</Button></div></Card>;
}
export function GoalsView({demo}:{demo:boolean}) {
  const [page,setPage]=useState(1),[edit,setEdit]=useState<Edit|null>(null);
  const today=localDay(),qc=useQueryClient(),toast=useToast();
  const q=useQuery({queryKey:["goals",page],queryFn:({signal})=>loadGoals(page,signal)});
  async function refresh(){await Promise.all([qc.invalidateQueries({queryKey:["goals"]}),qc.invalidateQueries({queryKey:["dashboard"]}),qc.invalidateQueries({queryKey:["accounts"]})]);}
  function saved(){const deleted=edit?.kind==="delete";setEdit(null);if(deleted&&page>1&&q.data?.items.length===1)setPage(p=>p-1);toast.show({title:deleted?"Goal deleted":"Goal saved",tone:"success"});void refresh();}
  return <div className="mx-auto max-w-6xl space-y-5"><header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">Goals</h1><p className="mt-1 text-sm text-muted-foreground">Set money aside for the things that matter.</p></div><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh goals" disabled={q.isFetching} onClick={()=>void q.refetch()}><RefreshCw/></Button><Button disabled={demo} onClick={()=>setEdit({kind:"create"})}><Plus/> New goal</Button></div></header>
    {demo&&<p className="text-sm text-muted-foreground">Demo mode · Read-only</p>}
    {q.isPending?<Loading/>:q.isError?<ErrorCard error={q.error} retry={()=>void q.refetch()}/>:<>{q.data.items.length?<div className="grid items-stretch gap-4 lg:grid-cols-2">{q.data.items.map(g=><GoalCard key={g.id} goal={g} today={today} demo={demo} open={setEdit}/>)}</div>:<EmptyState icon={Target} title="No goals yet" description="Create a goal linked to one of your asset accounts." action={!demo?<Button onClick={()=>setEdit({kind:"create"})}><Plus/> New goal</Button>:undefined}/>}{(page>1||q.data.pagination.totalPages>1)&&<div className="flex items-center justify-end gap-2"><Button variant="outline" size="icon" aria-label="Previous page" disabled={page===1} onClick={()=>setPage(p=>p-1)}><ChevronLeft/></Button><span className="text-sm text-muted-foreground">Page {page} of {q.data.pagination.totalPages}</span><Button variant="outline" size="icon" aria-label="Next page" disabled={page>=q.data.pagination.totalPages} onClick={()=>setPage(p=>p+1)}><ChevronRight/></Button></div>}</>}
    <p className="text-xs leading-5 text-muted-foreground">Money set aside stays in your linked accounts. Completion dates are estimates based on your average saving pace; one-off contributions may affect them.</p>
    {edit&&(edit.kind==="edit"||edit.kind==="delete"?<GoalManagementEditor key={`${edit.goal.id}:${edit.kind}`} edit={edit} close={()=>setEdit(null)} saved={saved} refresh={()=>void refresh()}/>:<GoalEditor key={edit.kind==="create"?"new":`${edit.goal.id}:${edit.kind}`} edit={edit} today={today} close={()=>setEdit(null)} saved={saved} refresh={()=>void refresh()}/>)}
    <div className="fixed bottom-20 right-4 z-50 w-[min(24rem,calc(100%-2rem))] sm:bottom-4"><Toast message={toast.message} onDismiss={toast.dismiss}/></div></div>;
}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="block space-y-1.5 text-sm font-medium"><span>{label}</span>{children}</label>;}
function GoalEditor({edit,today,close,saved,refresh}:{edit:AllocationEdit;today:string;close:()=>void;saved:()=>void;refresh:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null),id=useId(),lock=useRef(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const q=useQuery({queryKey:["goals","eligible-accounts"],queryFn:({signal})=>loadGoalAccounts(signal),enabled:edit.kind==="create"});
  const [name,setName]=useState(""),[target,setTarget]=useState(""),[start,setStart]=useState(today),[deadline,setDeadline]=useState(""),[notes,setNotes]=useState("");
  const [accountId,setAccountId]=useState(edit.kind==="create"?"":edit.goal.accounts?.[0]?.id??""),[value,setValue]=useState("");
  const account:Account|undefined=q.data?.find(a=>a.id===accountId);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  async function submit(e:FormEvent){e.preventDefault();if(lock.current)return;setError("");lock.current=true;setBusy(true);try{
    if(edit.kind==="create") {if(!account?.currency.code||account.currency.decimalPlaces===null)throw new Error("Choose an eligible account.");await createGoal({name,target,start,deadline,notes,accountId,currency:account.currency.code},account.currency.decimalPlaces);}
    else await adjustGoal(edit.goal,accountId,edit.kind,value);
    saved();
  }catch(e){setError(userErrorMessage(e,"write"));refresh();}finally{lock.current=false;setBusy(false);}}
  const title=edit.kind==="create"?"New goal":edit.kind==="add"?"Add money":"Remove money";
  return <dialog ref={ref} aria-labelledby={`${id}-title`} onCancel={e=>{e.preventDefault();if(!busy)close();}} className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-4 text-foreground shadow-card sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-dvh sm:w-[460px] sm:rounded-none sm:p-6"><header className="mb-5 flex items-start justify-between gap-3"><div><h2 id={`${id}-title`} className="text-xl font-semibold">{title}</h2><p className="mt-2 text-sm text-muted-foreground">{edit.kind==="create"?"Link a goal to an asset account.":`Adjust the allocation for ${edit.goal.name}. No bank transfer is created.`}</p></div><Button variant="ghost" size="icon" aria-label="Close" disabled={busy} onClick={close}><X/></Button></header>
    {edit.kind==="create"&&q.isPending?<Loading/>:edit.kind==="create"&&q.isError?<ErrorCard error={q.error} retry={()=>void q.refetch()}/>:<form className="space-y-4" onSubmit={submit}><fieldset disabled={busy} className="space-y-4">{edit.kind==="create"?<><Field label="Goal name"><Input required maxLength={255} value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Linked account"><Select required value={accountId} onChange={e=>setAccountId(e.target.value)}><option value="">Choose account</option>{q.data?.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency.code}</option>)}</Select></Field><Field label={`Target amount${account?.currency.code?` (${account.currency.code})`:""}`}><Input required inputMode="decimal" value={target} onChange={e=>setTarget(e.target.value)} placeholder="0.00"/></Field><Field label="Start date"><Input required type="date" value={start} onChange={e=>setStart(e.target.value)}/></Field><Field label="Target date (optional)"><Input type="date" value={deadline} onChange={e=>setDeadline(e.target.value)}/></Field><Field label="Notes"><textarea className="w-full rounded-md border border-input bg-card p-3 text-sm" rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></Field></>:<><Field label="Linked account"><Select required value={accountId} onChange={e=>setAccountId(e.target.value)}>{edit.goal.accounts?.map(a=>a.id&&<option key={a.id} value={a.id}>{a.name??a.id} · Allocated: {a.currentAmount??"Unknown"} {edit.goal.currency.code??""}</option>)}</Select></Field><Field label={`Amount (${edit.goal.currency.code??""})`}><Input required inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} placeholder="0.00"/></Field><p className="text-sm text-muted-foreground">This shows money set aside for the goal, not your account balance. You can only add available funds.</p></>}</fieldset>{error&&<p role="alert" className="break-words text-sm text-destructive">{error}</p>}<footer className="flex justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button type="submit" disabled={busy}>{busy?"Saving…":title}</Button></footer></form>}</dialog>;
}

function GoalManagementEditor({edit,close,saved,refresh}:{edit:ManagementEdit;close:()=>void;saved:()=>void;refresh:()=>void}) {
  const goal=edit.goal, deleting=edit.kind==="delete";
  const ref=useRef<HTMLDialogElement>(null), id=useId(), lock=useRef(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [name,setName]=useState(goal.name),[target,setTarget]=useState(goal.targetAmount?.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")??""),[deadline,setDeadline]=useState(goal.targetDate?.slice(0,10)??"");
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  async function submit(e:FormEvent) {
    e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError("");
    try {if(deleting)await deleteGoal(goal);else await editGoal(goal,{name,target,deadline});saved();}
    catch(e){setError(userErrorMessage(e,"write"));refresh();}
    finally{lock.current=false;setBusy(false);}
  }
  return <dialog ref={ref} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onCancel={e=>{e.preventDefault();if(!busy)close();}} className="ledgerly-overlay fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 text-foreground shadow-card sm:p-6">
    <header className="mb-5 flex items-start justify-between gap-3"><div className="min-w-0"><h2 id={`${id}-title`} className="text-xl font-semibold">{deleting?"Delete goal?":"Edit goal"}</h2><p id={`${id}-description`} className="mt-2 break-words text-sm text-muted-foreground">{deleting?"This permanently removes the goal and its allocation history. Your linked accounts and bank transactions remain unchanged.":"Update the goal details. Its currency and linked accounts will stay the same."}</p></div><Button variant="ghost" size="icon" aria-label="Close" disabled={busy} onClick={close}><X/></Button></header>
    <form className="space-y-4" onSubmit={submit}><fieldset disabled={busy} className="space-y-4">
      {deleting?<div className="space-y-2 rounded-lg border border-border p-4"><p className="break-words font-medium">{goal.name}</p><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">Allocated to goal</span><AccountValue value={goal.currentAmount} currency={goal.currency}/></div><p className="text-xs text-muted-foreground">Any reserved money will no longer be allocated to this goal. This cannot be undone.</p></div>:<>
        <Field label="Goal name"><Input required maxLength={255} value={name} onChange={e=>setName(e.target.value)}/></Field>
        <Field label={`Target amount (${goal.currency.code??"Unknown"})`}><Input required inputMode="decimal" value={target} onChange={e=>setTarget(e.target.value)}/></Field>
        <Field label="Target date (optional)"><Input type="date" value={deadline} onChange={e=>setDeadline(e.target.value)}/></Field>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"><span className="text-muted-foreground">Already saved</span><AccountValue value={goal.currentAmount} currency={goal.currency}/></div>
        <p className="text-xs text-muted-foreground">The target cannot be lower than the amount already saved. Remove money first if needed.</p>
      </>}
    </fieldset>{error&&<p role="alert" className="break-words text-sm text-destructive">{error}</p>}
    <footer className="flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={busy} onClick={close} autoFocus={deleting}>Cancel</Button><Button variant={deleting?"destructive":"default"} type="submit" disabled={busy}>{busy?(deleting?"Deleting…":"Saving…"):(deleting?"Delete goal":"Save changes")}</Button></footer></form>
  </dialog>;
}
