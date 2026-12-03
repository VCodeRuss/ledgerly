"use client";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";

type Review = { status: "review"; reviewId: string; groupId: string; title: string; range: { start: string; end: string }; rows: { journalId: string; description: string; amount: string; date: string; source: string; destination: string; selected: boolean }[] };
type Result = Review | { status: "not-submitted" | "undone" | "rejected-unchanged" | "uncertain" };
async function call(accountId: string, payload: Record<string, unknown>): Promise<Result> {
  try {
    const response = await fetch("/api/reconciliation/flag", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, accountId }), cache: "no-store" });
    if (!response.ok) return { status: "uncertain" };
    const result = await response.json() as Result;
    return result && ["review", "undone", "not-submitted", "uncertain", "rejected-unchanged"].includes(result.status) ? result : { status: "uncertain" };
  } catch { return { status: "uncertain" }; }
}
export function ReconciliationUndo({ accountId }: { accountId: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const lock = useRef(false);
  const query = useQueryClient();
  async function run(payload: Record<string, unknown>) {
    if (lock.current) return;
    lock.current = true; setPending(true);
    if (payload.action === "undo-confirm") setAttempted(true);
    try {
      const answer = await call(accountId, payload);
      setResult(answer);
      if (answer.status === "undone") { void query.invalidateQueries({ queryKey: ["accounts"] }); void query.invalidateQueries({ queryKey: ["transactions"] }); }
    } finally { lock.current = false; setPending(false); }
  }
  const review = result?.status === "review" ? result : null;
  return <section aria-label="Recorded reconciliation undo" className="min-w-0 space-y-3 rounded-lg border border-border p-3">
    <h3 className="font-medium">Undo recorded reconciliation</h3>
    <p className="text-sm text-muted-foreground">Disposable test only. Only the approved recorded operation can be reversed. Native corrections and other reconciliation history cannot be undone here.</p>
    {!attempted && (!result || result.status === "not-submitted") && <Button variant="outline" disabled={pending} onClick={() => void run({ action: "undo-review" })}>Review recorded undo</Button>}
    {review && !attempted && <div role="region" aria-label="Confirm recorded undo" className="space-y-2">
      <p className="break-words text-sm">Group #{review.groupId} · {review.title}</p>
      <p className="text-sm">Recorded statement period: {review.range.start} – {review.range.end}</p>
      {review.rows.map(row => <div key={row.journalId} className="break-words rounded-md border border-border p-2 text-sm"><p>Journal #{row.journalId} · {row.description}</p><p>{row.date} · {row.amount} PHP</p><p>{row.source} → {row.destination}</p><p>{row.selected ? "Reconciled → unreconciled" : "Remains unreconciled"}</p></div>)}
      <p className="text-sm text-muted-foreground">Confirming submits one flag reversal. No amount, correction or other journal may change. Do not retry an uncertain submission; check the recorded undo state instead.</p>
      <div className="flex flex-wrap gap-2"><Button variant="destructive" disabled={pending} onClick={() => void run({ action: "undo-confirm", reviewId: review.reviewId, confirmed: true })}>Confirm recorded undo</Button><Button variant="outline" disabled={pending} onClick={() => void run({ action: "undo-cancel", reviewId: review.reviewId })}>Cancel undo review</Button></div>
    </div>}
    {pending && <p role="status" className="text-sm">Checking recorded undo state…</p>}
    {result && result.status !== "review" && <p role="status" className="break-words text-sm">{result.status === "undone" ? "Flag reversal and scoped readback verified. Reload history and the statement to see current data." : result.status === "rejected-unchanged" ? "Backend rejected the reversal and scoped state is unchanged. Do not retry." : result.status === "not-submitted" ? "No eligible undo or no submission recorded. Review the original operation evidence before continuing." : "Undo unavailable, already reserved or uncertain. Do not retry. Check recorded undo state."}</p>}
    <Button variant="outline" disabled={pending} onClick={() => void run({ action: "undo-recover" })}>Check recorded undo state</Button>
  </section>;
}
