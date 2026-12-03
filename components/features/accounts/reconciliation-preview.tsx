"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useDateLabels } from "@/lib/shell/display-context";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { localDay, type CalendarRange } from "@/lib/firefly/calendar-date";
import { loadReconciliationStatement, type StatementData } from "@/lib/firefly/reconciliation-api";
import { reconciliationStatement } from "@/lib/firefly/reconciliation-model";
import { nativeReconciliationHref, needsExactDisplay, statementInputProblem, statementPageSize, validStatementEnding } from "@/lib/firefly/reconciliation-view";
import type { Account } from "@/lib/firefly/mappers";
import { AccountValue } from "./shared";
import { ReconciliationBatch } from "./reconciliation-batch";
import { ReconciliationUndo } from "./reconciliation-undo";
import { ReconciliationApply } from "./reconciliation-apply";
import { ReconciliationHistoryPanel } from "./reconciliation-history";
import { validFlagRequest } from "@/lib/firefly/reconciliation-preflight";

function ExactValue({ value, currency }: { value: string; currency: Account["currency"] }) {
  return needsExactDisplay(value, currency.decimalPlaces)
    ? <span className="money-text break-all">{value} {currency.code}</span>
    : <AccountValue value={value} currency={currency}/>;
}

export default function ReconciliationPreview({ account, demo, nativeBase, flagTest = false, undoTest = false, batchTest = false, batchProduction = false }: { account: Account; demo: boolean; nativeBase: string | null; flagTest?: boolean; undoTest?: boolean; batchTest?: boolean; batchProduction?: boolean }) {
  const today = demo ? "2026-11-27" : localDay();
  const id = useId();
  const { dateLabel } = useDateLabels();
  const [range, setRange] = useState<CalendarRange>(() => ({ start: `${today.slice(0, 7)}-01`, end: today }));
  const [ending, setEnding] = useState("");
  const [data, setData] = useState<StatementData | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function resetRead() {
    active.current?.abort();
    active.current = null;
    setData(null);
    setSelected([]);
    setPage(0);
    setLoading(false);
    setProblem(null);
  }
  function changeDate(key: keyof CalendarRange, value: string) {
    resetRead();
    setRange(current => ({ ...current, [key]: value }));
  }
  async function load() {
    resetRead();
    const invalid = statementInputProblem(range, today, ending);
    if (invalid) { setProblem(invalid); return; }
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    try {
      const result = await loadReconciliationStatement(account.id, range, today, controller.signal);
      if (controller.signal.aborted || active.current !== controller) return;
      if (result.account.id !== account.id || result.account.currency.code !== account.currency.code) {
        setProblem("The account currency or identity changed. Refresh the account before continuing.");
        return;
      }
      setData(result);
    } catch (error) {
      if (!controller.signal.aborted && active.current === controller) setProblem(userErrorMessage(error));
    } finally {
      if (!controller.signal.aborted && active.current === controller) { active.current = null; setLoading(false); }
    }
  }
  const inputValid = validStatementEnding(ending);
  const preview = useMemo(() => data && inputValid ? reconciliationStatement({ ...data, statementEndingBalance: ending, selectedJournalIds: selected }) : null, [data, ending, inputValid, selected]);
  const valid = preview && preview.status !== "unavailable" ? preview : null;
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const pages = valid ? Math.max(1, Math.ceil(valid.rows.length / statementPageSize)) : 1;
  const pageIndex = Math.min(page, pages - 1);
  const visible = valid?.rows.slice(pageIndex * statementPageSize, (pageIndex + 1) * statementPageSize) ?? [];
  const nativeHref = !demo && !loading && ((preview && preview.status !== "exact") || problem) ? nativeReconciliationHref(nativeBase, account.id, range, today) : null;
  const currency = data?.account.currency ?? account.currency;
  const flagRequest = { accountId: account.id, range, today, statementEndingBalance: ending, selectedJournalIds: selected };
  const eligible = flagTest && valid?.status === "exact" && validFlagRequest(flagRequest);

  return <Card role="region" aria-labelledby={`${id}-title`} className="min-w-0 space-y-5">
    <div><h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">Reconciliation preview</h2><p className="mt-1 text-sm text-muted-foreground">Compare your bank statement with recorded activity in {account.currency.code ?? "the account currency"}. This preview does not change any transactions.</p></div>
    <form noValidate className="space-y-3" onSubmit={e => { e.preventDefault(); void load(); }}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <div className="min-w-0 space-y-1"><label htmlFor={`${id}-start`} className="text-sm font-medium">Statement start</label><Input id={`${id}-start`} type="date" min="1970-01-04" max={today} value={range.start} onChange={e => changeDate("start", e.target.value)}/></div>
        <div className="min-w-0 space-y-1"><label htmlFor={`${id}-end`} className="text-sm font-medium">Statement end</label><Input id={`${id}-end`} type="date" min="1970-01-04" max={today} value={range.end} onChange={e => changeDate("end", e.target.value)}/></div>
        <div className="min-w-0 space-y-1"><label htmlFor={`${id}-ending`} className="text-sm font-medium">Statement ending balance ({account.currency.code ?? "currency"})</label><Input id={`${id}-ending`} type="text" inputMode="decimal" maxLength={100} autoComplete="off" placeholder="0.00" value={ending} aria-invalid={ending !== "" && !inputValid} onChange={e => { setEnding(e.target.value); setProblem(null); }}/></div>
      </div>
      <Button type="submit" variant="outline" disabled={loading}>{loading ? "Loading statement…" : data ? "Reload statement" : "Load statement"}</Button>
    </form>
    {loading && <p role="status" className="text-sm text-muted-foreground">Checking complete activity and dated balances…</p>}
    {problem && <p role="alert" className="break-words text-sm text-destructive">{problem}</p>}
    {data && !inputValid && <p role="alert" className="text-sm text-destructive">Enter a valid statement ending balance to display the preview.</p>}
    {preview?.status === "unavailable" && <div role="status" className="space-y-1 rounded-md border border-border p-3"><p className="font-medium">Statement preview unavailable</p><p className="text-sm text-muted-foreground">{preview.reason === "unsupported-journal" ? "This period contains already-reconciled, special or unsupported currency activity. Review it in Firefly III." : "The complete statement could not be verified. Reload or choose another date range."}</p></div>}
    {valid && data && <>
      <div aria-live="polite" aria-atomic="true" className="space-y-3 rounded-lg border border-border p-3"><dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0"><dt className="text-xs text-muted-foreground">Opening balance · {dateLabel(data.opening?.day)}</dt><dd><ExactValue value={data.opening!.amount!} currency={currency}/></dd></div>
        <div className="min-w-0"><dt className="text-xs text-muted-foreground">Selected movement</dt><dd><ExactValue value={valid.selectedMovement} currency={currency}/></dd></div>
        <div className="min-w-0"><dt className="text-xs text-muted-foreground">Calculated ending balance</dt><dd><ExactValue value={valid.calculatedEndingBalance} currency={currency}/></dd></div>
        <div className="min-w-0"><dt className="text-xs text-muted-foreground">Difference</dt><dd data-testid="reconciliation-difference" className={valid.status === "exact" ? "font-medium text-success" : "font-medium text-foreground"}><ExactValue value={valid.difference} currency={currency}/></dd></div>
      </dl>
        <p className="text-sm text-muted-foreground">{valid.status === "exact" ? (flagTest ? "Statement balances match for the loaded activity. Reload the statement after a confirmed update." : "Statement balances match for the current selection. No flags have been changed.") : "The calculated ending balance differs from the statement. Complete any correction in Firefly III."}</p>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">Transaction checklist</h3><p className="text-sm text-muted-foreground">{selected.length} of {valid.rows.length} selected</p></div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={!valid.rows.length || selected.length === valid.rows.length} onClick={() => setSelected(valid.rows.map(row => row.journalId))}>Select all</Button><Button variant="ghost" size="sm" disabled={!selected.length} onClick={() => setSelected([])}>Clear selection</Button></div>
        {!valid.rows.length ? <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">No eligible activity in this period.</p> : <div className="divide-y divide-border rounded-lg border border-border" role="group" aria-label="Statement journals">{visible.map(row => <label key={row.journalId} className="flex min-h-14 cursor-pointer items-center gap-3 p-3 hover:bg-muted/40">
          <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={selectedSet.has(row.journalId)} onChange={e => { const checked = e.target.checked; setSelected(current => checked ? [...current.filter(j => j !== row.journalId), row.journalId] : current.filter(j => j !== row.journalId)); }}/>
          <span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{row.description}</span><span className="block text-xs text-muted-foreground">{dateLabel(row.day)} · Journal #{row.journalId} · Group #{row.groupId}</span></span>
          <span className="min-w-0 max-w-[45%] text-right"><ExactValue value={row.movement} currency={currency}/></span>
        </label>)}</div>}
        {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="outline" disabled={pageIndex === 0} onClick={() => setPage(pageIndex - 1)}>Previous</Button><span role="status" className="text-sm text-muted-foreground">Page {pageIndex + 1} of {pages}</span><Button variant="outline" disabled={pageIndex + 1 >= pages} onClick={() => setPage(pageIndex + 1)}>Next</Button></div>}
      </div>
    </>}
    {!demo && !loading && ((preview && preview.status !== "exact") || problem) && !nativeHref && <p className="text-sm text-muted-foreground">To continue, open your Firefly III account directly and choose its reconciliation workflow.</p>}
    {nativeHref && <a href={nativeHref} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>Open Firefly III reconciliation <ExternalLink/></a>}
    {flagTest && !demo && <ReconciliationApply key={JSON.stringify([range, ending, selected, data?.activity])} accountId={account.id} preview={eligible ? data : null} request={eligible ? flagRequest : null}/>}
    {!demo && <ReconciliationHistoryPanel key={JSON.stringify([account.id, account.currency.code, range, today])} accountId={account.id} currency={account.currency.code} range={range} today={today} nativeBase={nativeBase}/>}
    {(batchTest || batchProduction) && !demo && <ReconciliationBatch key={account.id} accountId={account.id} production={batchProduction} range={range}/>}
    {flagTest && undoTest && !demo && <ReconciliationUndo key={account.id} accountId={account.id}/>}
    {!flagTest && !batchProduction && <p className="text-xs text-muted-foreground">Read-only preview. Selections are not saved. Applying reconciliation flags is not available here yet.</p>}
  </Card>;
}
