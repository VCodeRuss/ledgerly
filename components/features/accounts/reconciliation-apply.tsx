"use client";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import type { StatementData } from "@/lib/firefly/reconciliation-api";
import type { FlagRequest } from "@/lib/firefly/reconciliation-preflight";

type Review = { status: "review"; reviewId: string; groupId: string; title: string; range: { start: string; end: string }; ending: string; rows: { journalId: string; description: string; amount: string; date: string; source: string; destination: string; selected: boolean }[] };
type Result = Review | { status: "applied" | "rejected-unchanged" | "not-submitted" | "uncertain" };
async function call(accountId: string, payload: Record<string, unknown>): Promise<Result> {
  try {
    const response = await fetch("/api/reconciliation/flag", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, accountId }), cache: "no-store" });
    if (!response.ok) return { status: "uncertain" };
    const result = await response.json() as Result;
    return result && ["review", "applied", "rejected-unchanged", "not-submitted", "uncertain"].includes(result.status) ? result : { status: "uncertain" };
  } catch { return { status: "uncertain" }; }
}
export function ReconciliationApply({ accountId, preview, request }: { accountId: string; preview: StatementData | null; request: FlagRequest | null }) {
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const query = useQueryClient();
  async function run(payload: Record<string, unknown>) {
    if (lock.current) return;
    lock.current = true; setPending(true);
    try {
      const answer = await call(accountId, payload);
      setResult(answer);
      if (answer.status === "applied") { void query.invalidateQueries({ queryKey: ["accounts"] }); void query.invalidateQueries({ queryKey: ["transactions"] }); }
    } finally { lock.current = false; setPending(false); }
  }
  const reviewed = result?.status === "review" ? result : null;
  const canReview = preview && request && (!result || result.status === "not-submitted");
  return <section aria-label="Disposable reconciliation apply" className="space-y-3 rounded-lg border border-border p-3">
    <p className="font-medium">Reconciliation flag verification</p>
    <p className="text-sm text-muted-foreground">Disposable test only. Confirm only the selected journal flag; amounts and the other journal must remain unchanged.</p>
    {canReview && <Button disabled={pending} onClick={() => void run({ action: "review", request, preview })}>Review reconciliation</Button>}
    {reviewed && request && <div className="space-y-2" role="region" aria-label="Confirm reconciliation">
      <p className="break-words text-sm">Group #{reviewed.groupId} · {reviewed.title}</p>
      <p className="text-sm">{reviewed.range.start} – {reviewed.range.end} · Statement ending balance {reviewed.ending} PHP</p>
      {reviewed.rows.map(row => <div key={row.journalId} className="break-words rounded-md border border-border p-2 text-sm"><p>Journal #{row.journalId} · {row.description}</p><p>{row.date} · {row.amount} PHP</p><p>{row.source} → {row.destination}</p><p>{row.selected ? "Unreconciled → reconciled" : "Remains unreconciled"}</p></div>)}
      <p className="text-sm text-muted-foreground">This writes one flag. No correction is created. An uncertain response must be checked before taking any other action.</p>
      <div className="flex flex-wrap gap-2"><Button disabled={pending} onClick={() => void run({ action: "confirm", reviewId: reviewed.reviewId, confirmed: true })}>Confirm reconciliation</Button><Button variant="outline" disabled={pending} onClick={() => void run({ action: "cancel", reviewId: reviewed.reviewId })}>Cancel review</Button></div>
    </div>}
    {pending && <p role="status" className="text-sm">Checking reconciliation state…</p>}
    {result && result.status !== "review" && <p role="status" className="text-sm break-words">{result.status === "applied" ? "Flag applied and scoped readback verified. Reload the statement to see current data." : result.status === "not-submitted" ? "No write submitted by this request. Reload and review the statement." : result.status === "rejected-unchanged" ? "Backend rejected the update and scoped readback is unchanged. Do not retry this operation." : "Outcome uncertain or operation already reserved. Do not retry. Check recorded state."}</p>}
    <Button variant="outline" disabled={pending} onClick={() => void run({ action: "recover" })}>Check recorded state</Button>
  </section>;
}
