"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Row = { journalId: string; description: string; date: string; amount: string; reconciled: boolean; source?: string; destination?: string; sourceId?: string; destinationId?: string; selected?: boolean; groupId?: string };
type Statement = { range: { start: string; end: string }; opening: string; closing: string; currency: string; writeEnabled: boolean };
type Preview = Statement & { status: "preview"; token: string; rows: Row[] };
type Review = Statement & { status: "review"; token: string; operationId: string; continuation?: boolean; direction: "apply" | "undo"; statementEndingBalance: string; groups: { groupId: string; title: string | null; rows: Row[] }[] };
type Recovery = { status: "recovery"; operationId?: string; canReviewRemaining?: boolean; orphanedEvidence?: boolean; locks?: string[]; completeAndCurrent: boolean; snapshotMatchesVerifiedPrefix: boolean; progress: { status: string; rows: { groupId: string; status: string }[] } };
type History = { status: "history"; operations: {operationId:string; direction:"apply"|"undo"; originalApply:string|null; status:string}[]; truncated:boolean };
type Result = Preview | Review | Recovery | History | { status: "blocked" | "not-enabled" | "cancelled" | "complete" | "stale" | "stopped" };
async function call(accountId: string, input: Record<string, unknown>): Promise<Result> {
  try {
    const r = await fetch("/api/reconciliation/batch", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ ...input, accountId }) });
    if (!r.ok) return { status: "blocked" };
    return await r.json() as Result;
  } catch { return { status: "blocked" }; }
}
export function ReconciliationBatch({ accountId, production = false, range }: { accountId: string; production?: boolean; range?: {start:string;end:string} }) {
  const [result,setResult] = useState<Result | null>(null), [ending,setEnding] = useState(""), [selected,setSelected] = useState<string[]>([]), [operationId,setOperationId] = useState(""), [pending,setPending] = useState(false);
  const lock = useRef(false);
  const preview = result?.status === "preview" ? result : null, review = result?.status === "review" ? result : null;
  async function run(input: Record<string, unknown>) {
    if (lock.current) return;
    lock.current = true; setPending(true);
    try {
      const response = await call(accountId,input);
      setResult(response);
      if (response.status === "preview") { setSelected([]); setEnding(""); }
      if (response.status === "review") setOperationId(response.operationId);
    } finally { lock.current = false; setPending(false); }
  }
  return <section aria-label={production ? "Reconciliation apply and undo" : "Batch reconciliation verification"} className="space-y-3 rounded-lg border border-border p-3">
    <h3 className="font-medium">{production ? "Apply and undo reconciliation" : "Batch reconciliation verification"}</h3>
    <p className="text-sm text-muted-foreground">{production ? "Choose a closed multi-day statement period above. Only supported statements can be applied. Firefly III does not provide conditional updates; avoid concurrent edits in other clients." : "Disposable verification only. Financial writes are disabled in this version of the workflow."}</p>
    <Button variant="outline" disabled={pending || !!review} onClick={() => void run(production ? {action:"inspect",range} : {action:"inspect"})}>Load batch statement</Button>
    {preview && <div className="space-y-3">
      <p className="text-sm">{preview.range.start} – {preview.range.end} · {preview.currency}</p>
      <p className="text-sm">Opening {preview.opening} · Closing {preview.closing}</p>
      {preview.rows.map(row => <label key={row.journalId} className="flex items-start gap-2 rounded-md border border-border p-2 text-sm">
        <input type="checkbox" checked={row.reconciled || selected.includes(row.journalId)} disabled={pending || row.reconciled} onChange={e => setSelected(prev => e.target.checked ? [...prev,row.journalId] : prev.filter(id=>id!==row.journalId))}/>
        <span className="min-w-0 break-words">{row.description} · {row.amount} {preview.currency}<span className="block text-muted-foreground">{row.date} · {row.source} → {row.destination} · {row.reconciled ? "Already reconciled" : "Unreconciled"}</span></span>
      </label>)}
      <label className="block space-y-1 text-sm">Statement ending balance ({preview.currency})<Input value={ending} maxLength={16} inputMode="decimal" disabled={pending} onChange={e=>setEnding(e.target.value)}/></label>
      <Button disabled={pending || !selected.length || !/^-?\d{1,12}(?:\.\d{1,2})?$/.test(ending)} onClick={()=>void run({action:"review-apply",previewToken:preview.token,statementEndingBalance:ending,selectedJournalIds:selected})}>Review selected journals</Button>
    </div>}
    {review && <div className="space-y-2" role="region" aria-label="Review batch reconciliation">
      <p className="font-medium">{review.continuation ? "Review remaining groups" : review.direction === "apply" ? "Review apply" : "Review recorded undo"}</p>
      <p className="text-sm">{review.range.start} – {review.range.end} · Original statement ending {review.statementEndingBalance} {review.currency}</p>
      <p className="text-sm">Opening {review.opening} · Closing {review.closing} {review.currency}</p>
      {review.groups.map(group=><div key={group.groupId} className="space-y-2 rounded-md border border-border p-2 text-sm"><p className="break-words font-medium">Group #{group.groupId} · {group.title}</p>{group.rows.map(row=><div key={row.journalId} className="break-words"><p>Journal #{row.journalId} · {row.description} · {row.amount} {review.currency}</p><p>{row.date} · Account #{row.sourceId} → #{row.destinationId}</p><p>{row.selected ? (row.reconciled ? "Unreconciled → reconciled" : "Reconciled → unreconciled") : (row.reconciled ? "Remains reconciled" : "Remains unreconciled")}</p></div>)}</div>)}
      {review.continuation && <p className="text-sm">Only groups not previously submitted are included. Verified groups will not be submitted again.</p>}
      <p className="text-sm text-muted-foreground">Only the selected flags may change. No balance correction is created. Do not make concurrent edits; if the result is uncertain, check the recorded state instead of repeating the submission.</p>
      <div className="flex flex-wrap gap-2"><Button disabled={pending || !review.writeEnabled} onClick={()=>void run({action:"confirm",token:review.token,confirmed:true})}>Confirm {review.direction}</Button><Button variant="outline" disabled={pending} onClick={()=>void run({action:"cancel",token:review.token})}>Cancel review</Button></div>
    </div>}
    {production && <Button variant="outline" disabled={pending || !!review} onClick={()=>void run({action:"history"})}>Load recorded operations</Button>}
    {result?.status === "history" && <div className="space-y-2 text-sm">{!result.operations.length && <p>No recorded operations.</p>}{result.operations.map(op=><div key={op.operationId} className="rounded-md border border-border p-2 break-words"><p>{op.direction === "apply" ? "Apply" : "Undo"} · {op.status}</p><p>{op.operationId}</p><Button variant="outline" size="sm" disabled={pending} onClick={()=>{setOperationId(op.operationId);void run({action:"recover",operationId:op.operationId});}}>Check recorded state</Button></div>)}{result.truncated && <p>Showing recent operations and incomplete operations. Older operation IDs can be entered below.</p>}</div>}
    <label className="block space-y-1 text-sm">Recorded operation ID<Input value={operationId} maxLength={36} autoComplete="off" disabled={pending || !!review} onChange={e=>setOperationId(e.target.value)}/></label>
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={pending || !!review || !operationId} onClick={()=>void run({action:"recover",operationId})}>Check recorded state</Button><Button variant="outline" disabled={pending || !!review || !operationId} onClick={()=>void run({action:"review-undo",operationId})}>Review recorded undo</Button></div>
    {pending && <p role="status" className="text-sm">Checking reconciliation state…</p>}
    {result?.status === "recovery" && <div role="status" className="space-y-1 text-sm"><p>{result.completeAndCurrent ? "Recorded operation verified and current." : "Recorded state requires review. Do not retry."}</p>{result.progress.rows.map(row=><p key={row.groupId}>Group #{row.groupId}: {row.status}</p>)}{production && !!result.locks?.length && <p>A mutation lock exists. Stop and have the deployment administrator inspect the retained evidence before attempting further writes.</p>}{production && result.orphanedEvidence && <p>Unreserved evidence files exist. Further writes are blocked pending administrator review.</p>}{production && result.canReviewRemaining && result.operationId && <Button variant="outline" disabled={pending} onClick={()=>void run({action:"review-remaining",operationId:result.operationId})}>Review remaining groups</Button>}</div>}
    {result && !["preview","review","recovery","history"].includes(result.status) && <p role="status" className="text-sm">{result.status === "cancelled" ? "Review cancelled." : result.status === "not-enabled" ? "Financial writes are disabled." : result.status === "complete" ? "Operation verified. Reload the statement." : "Operation unavailable or uncertain. Check recorded state before proceeding."}</p>}
  </section>;
}
