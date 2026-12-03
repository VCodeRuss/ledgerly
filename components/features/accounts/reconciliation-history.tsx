"use client";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { loadReconciliationStatement } from "@/lib/firefly/reconciliation-api";
import { reconciliationHistory, type ReconciliationHistory } from "@/lib/firefly/reconciliation-history";
import { nativeReconciliationHref, statementPageSize } from "@/lib/firefly/reconciliation-view";
import type { CalendarRange } from "@/lib/firefly/calendar-date";

export function ReconciliationHistoryPanel({ accountId, currency, range, today, nativeBase }: { accountId: string; currency: string | null; range: CalendarRange; today: string; nativeBase: string | null }) {
  const [result, setResult] = useState<ReconciliationHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function load() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true); setResult(null); setPage(0);
    try {
      const data = await loadReconciliationStatement(accountId, range, today, controller.signal);
      if (active.current !== controller || controller.signal.aborted) return;
      setResult(data.account.id === accountId && data.account.currency.code === currency ? reconciliationHistory(data) : { status: "unavailable", rows: [] });
    } catch {
      if (active.current === controller && !controller.signal.aborted) setResult({ status: "unavailable", rows: [] });
    } finally {
      if (active.current === controller && !controller.signal.aborted) { active.current = null; setLoading(false); }
    }
  }
  const href = nativeReconciliationHref(nativeBase, accountId, range, today);
  const pages = Math.max(1, Math.ceil((result?.rows.length ?? 0) / statementPageSize));
  return <section aria-label="Reconciliation history" className="min-w-0 space-y-3 rounded-lg border border-border p-3">
    <h3 className="font-medium">Reconciliation history</h3>
    <p className="text-sm text-muted-foreground">Current reconciled journals and identifiable correction entries for the chosen transaction dates. Reconciliation date, actor and statement session are unknown.</p>
    <Button variant="outline" disabled={loading} onClick={() => void load()}>{loading ? "Loading history…" : result ? "Reload history" : "Load history"}</Button>
    {loading && <p role="status" className="text-sm">Checking complete activity…</p>}
    {result?.status === "unavailable" && <p role="alert" className="text-sm text-destructive">History unavailable. Complete activity, flags or native amounts could not be verified. Reload or narrow the dates.</p>}
    {result?.status === "complete" && <>
      <p role="status" className="text-sm text-muted-foreground">{result.rows.length ? `${result.rows.length} recorded entries in this period.` : "No verified reconciled journals or correction entries in this period."}</p>
      {result.rows.length > 0 && <div className="divide-y divide-border rounded-md border border-border">{result.rows.slice(page * statementPageSize, (page + 1) * statementPageSize).map(row => <div key={row.journalId} className="min-w-0 space-y-1 p-3 text-sm">
        <p className="break-words font-medium">{row.description}</p>
        <p className="break-words text-muted-foreground">Transaction date: {row.day} · Journal #{row.journalId} · Group #{row.groupId}</p>
        <p>{row.kind === "correction" ? "Reconciliation correction" : "Reconciled journal"}</p>
        <p className="money-text break-all">{row.incoming ? "+" : "−"}{row.amount} {row.currency}</p>
      </div>)}</div>}
      {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="outline" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous history page</Button><span role="status" className="text-sm">Page {page + 1} of {pages}</span><Button variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>Next history page</Button></div>}
    </>}
    {result && <><p className="text-sm text-muted-foreground">Read-only history. History entries cannot be reversed directly.</p>{href && <a href={href} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>Review history in Firefly III</a>}</>}
  </section>;
}
