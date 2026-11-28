"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { loadCurrencySettings, saveCurrencyChange, saveCurrencyDefinition } from "@/lib/firefly/currency-management-api";
import { currencyState, isManagedCurrencyCode, definitionDraft, canDeleteDefinition, type CurrencyChange, type CurrencyDefinition, type CurrencyDefinitionChange } from "@/lib/firefly/currency-management-model";

import type { Currency } from "@/lib/firefly/mappers";

const key = ["settings", "currencies"] as const;
export function CurrencySettings({ demo }: { demo: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: key, queryFn: ({ signal }) => loadCurrencySettings(signal), staleTime: 0 });
  const [enableCode, setEnableCode] = useState("");
  const [primaryCode, setPrimaryCode] = useState("");
  const [confirm, setConfirm] = useState<CurrencyChange | null>(null);
  const [definitionCode, setDefinitionCode] = useState("");
  const [definition, setDefinition] = useState<{ original?: Currency; draft: CurrencyDefinition } | null>(null);
  const [remove, setRemove] = useState<{ original: Currency; confirmation: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  async function apply(change: CurrencyChange) {
    if (demo || lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const after = await saveCurrencyChange(change);
      // Cancel stale reads before replacing the verified snapshot. Invalidate all currency-dependent views.
      await qc.cancelQueries();
      qc.setQueryData(key, after);
      setConfirm(null);
      setEnableCode("");
      setPrimaryCode("");
      setNotice({ text: change.action === "primary" ? `${change.code} is now your primary currency.` : `${change.code} ${change.action === "enable" ? "enabled" : "disabled"}.`, error: false });
    } catch (error) {
      setNotice({ text: userErrorMessage(error,"write"), error: true });
      setConfirm(null);
    } finally {
      try { await qc.invalidateQueries(); }
      finally { lock.current = false; setBusy(false); }
    }
  }
  async function applyDefinition(change: CurrencyDefinitionChange) {
    if (demo || lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const after = await saveCurrencyDefinition(change);
      await qc.cancelQueries();
      qc.setQueryData(key, after);
      setDefinition(null);
      setRemove(null);
      setDefinitionCode("");
      setEnableCode("");
      setPrimaryCode("");
      setNotice({ text: change.action === "create" ? "Currency created and enabled." : change.action === "edit" ? "Currency definition updated." : "Currency definition deleted.", error: false });
    } catch (error) {
      setNotice({ text: userErrorMessage(error,"write"), error: true });
    } finally {
      try { await qc.invalidateQueries(); }
      finally { lock.current = false; setBusy(false); }
    }
  }
  function submitDefinition(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (definition) void applyDefinition(definition.original ? { action: "edit", original: definition.original, draft: definition.draft } : { action: "create", draft: definition.draft });
  }
  function field<K extends keyof CurrencyDefinition>(name: K, value: CurrencyDefinition[K]) {
    setDefinition(old => old ? { ...old, draft: { ...old.draft, [name]: value } } : null);
  }
  const state = q.data && currencyState(q.data);
  const selected = q.data?.find(c => c.code === definitionCode);
  const disabled = (q.data ?? []).filter(c => c.enabled === false && isManagedCurrencyCode(c.code));
  const choices = state ? state.enabled.filter(c => c.code !== state.primary.code && isManagedCurrencyCode(c.code)) : [];
  const locked = demo || busy || q.isFetching || q.isError || confirm !== null || definition !== null || remove !== null;
  return <Card className="space-y-5" aria-busy={busy || q.isFetching}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold tracking-tight">Currencies</h2><p className="mt-1 text-sm text-muted-foreground">Manage the currencies you use.</p></div><Button variant="outline" disabled={busy || q.isFetching || confirm !== null || definition !== null || remove !== null} onClick={() => void q.refetch()}>Refresh</Button></div>
    {demo && <p className="text-sm text-muted-foreground">Demo mode is read-only.</p>}
    {q.isPending && <div role="status" className="space-y-2"><div className="h-12 animate-pulse rounded-md bg-muted"/><div className="h-12 animate-pulse rounded-md bg-muted"/><span className="sr-only">Loading currencies</span></div>}
    {q.isError && <p role="alert" className="text-sm text-destructive">{userErrorMessage(q.error)} Refresh before changing settings.</p>}
    {state && <>
      <div className="rounded-lg border border-border bg-muted/30 p-4"><p className="text-xs text-muted-foreground">Primary currency</p><p className="mt-1 text-lg font-semibold">{state.primary.code} · {state.primary.name}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">The primary currency changes your default reporting currency, not existing amounts.</p></div>
      <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 basis-48 space-y-2"><span className="block text-sm font-medium">Change primary currency</span><Select value={primaryCode} disabled={locked || !choices.length} onChange={e => setPrimaryCode(e.target.value)}><option value="">Choose enabled currency</option>{choices.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</Select></label><Button variant="outline" disabled={locked || !choices.some(c => c.code === primaryCode)} onClick={() => setConfirm({ code: primaryCode, action: "primary" })}>Set primary</Button></div>
      <div className="space-y-2"><h3 className="text-sm font-semibold">Enabled currencies</h3><div className="divide-y divide-border rounded-lg border border-border">{state.enabled.map(c => <div key={c.id} className="flex flex-wrap items-center gap-3 p-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-lg font-medium" aria-hidden="true">{c.symbol || c.code}</div><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{c.code} · {c.name}</p><p className="text-xs text-muted-foreground">{c.decimalPlaces === null ? "Precision unavailable" : `${c.decimalPlaces} decimal places`}{c.primary ? " · Primary" : ""}</p></div>{!c.primary && isManagedCurrencyCode(c.code) && <Button variant="ghost" disabled={locked || state.enabled.length <= 1} aria-label={`Disable ${c.code}`} onClick={() => setConfirm({ code: c.code, action: "disable" })}>Disable</Button>}</div>)}</div></div>
      <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 basis-48 space-y-2"><span className="block text-sm font-medium">Enable a currency</span><Select value={enableCode} disabled={locked || !disabled.length} onChange={e => setEnableCode(e.target.value)}><option value="">Select currency</option>{disabled.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</Select></label><Button disabled={locked || !disabled.some(c => c.code === enableCode)} onClick={() => void apply({ code: enableCode, action: "enable" })}>Enable</Button></div>
      {confirm && <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4"><h3 className="text-sm font-semibold">{confirm.action === "primary" ? `Make ${confirm.code} the primary currency?` : `Disable ${confirm.code}?`}</h3><p className="text-sm text-muted-foreground">{confirm.action === "primary" ? "Existing balances and transaction currencies will not change." : "Firefly III will reject the change if the currency is still in use. Do not remove financial records just to disable a currency."}</p><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>Cancel</Button><Button variant={confirm.action === "disable" ? "destructive" : "default"} disabled={busy || q.isFetching || q.isError} onClick={() => void apply(confirm)}>{busy ? "Saving…" : "Confirm"}</Button></div></div>}
      <div className="space-y-3 border-t border-border pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Currency definitions</h3><p className="mt-1 text-xs text-muted-foreground">Add a currency with your own three-letter code, symbol and decimal places. Changes require owner permissions and may affect other financial administrations.</p></div><Button disabled={locked} onClick={() => { setNotice(null); setDefinition({ draft: definitionDraft() }); }}>Add custom currency</Button></div>
        <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 basis-48 space-y-2"><span className="block text-sm font-medium">Manage currency definition</span><Select value={definitionCode} disabled={locked} onChange={e => setDefinitionCode(e.target.value)}><option value="">Select currency</option>{q.data?.filter(c => isManagedCurrencyCode(c.code)).map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}{c.enabled ? "" : " (disabled)"}</option>)}</Select></label><Button variant="outline" disabled={locked || !selected} onClick={() => { if (selected) { setNotice(null); setDefinition({ original: selected, draft: definitionDraft(selected) }); } }}>Edit</Button><Button variant="destructive" disabled={locked || !selected || !canDeleteDefinition(selected)} onClick={() => { if (selected && canDeleteDefinition(selected)) { setNotice(null); setRemove({ original: selected, confirmation: "" }); } }}>Delete</Button></div>
        {selected && !canDeleteDefinition(selected) && <p className="text-xs text-muted-foreground">Only disabled custom currencies that are not primary can be deleted here. Recognized standard currencies are protected.</p>}
        {definition && <form onSubmit={submitDefinition} className="space-y-4 rounded-lg border border-border bg-muted/30 p-4" autoComplete="off"><h3 className="font-semibold">{definition.original ? `Edit ${definition.original.code}` : "Add custom currency"}</h3><fieldset disabled={busy || q.isFetching || q.isError} className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-2"><span className="block text-sm font-medium">Currency name</span><Input required maxLength={255} value={definition.draft.name} onChange={e => field("name", e.target.value)} placeholder="e.g. Store credits"/></label>
          <label className="space-y-2"><span className="block text-sm font-medium">Currency code</span><Input required maxLength={3} disabled={!!definition.original} value={definition.draft.code} onChange={e => field("code", e.target.value.toUpperCase())} placeholder="e.g. XCR"/></label>
          <label className="space-y-2"><span className="block text-sm font-medium">Currency symbol</span><Input required maxLength={32} value={definition.draft.symbol} onChange={e => field("symbol", e.target.value)} placeholder="e.g. CR"/></label>
          <label className="space-y-2"><span className="block text-sm font-medium">Decimal places</span><Select required disabled={!!definition.original} value={definition.draft.decimalPlaces} onChange={e => field("decimalPlaces", e.target.value)}>{definition.original && !Array.from({length:13}, (_,i)=>String(i)).includes(definition.draft.decimalPlaces) && <option value={definition.draft.decimalPlaces}>{definition.draft.decimalPlaces || "Unknown"}</option>}{Array.from({ length: 13 }, (_, i) => <option key={i} value={String(i)}>{i}</option>)}</Select></label>
        </fieldset><p className="text-xs text-muted-foreground">{definition.original ? "Code and decimal precision are locked to protect existing records. Only the name and symbol are changed." : "The new currency will be enabled, but will not become primary. Codes, names and symbols must be unique."}</p><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setDefinition(null)}>Cancel</Button><Button type="submit" disabled={busy || q.isFetching || q.isError}>{busy ? "Saving…" : definition.original ? "Save changes" : "Create currency"}</Button></div></form>}
        {remove && <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4"><h3 className="font-semibold">Delete {remove.original.code}?</h3><p className="text-sm text-muted-foreground">Delete only if you know the custom currency is unused. Other administrations, rules or exchange rates may still rely on it. If unsure, disable it instead.</p><label className="block space-y-2"><span className="block text-sm font-medium">Type {remove.original.code} to confirm</span><Input value={remove.confirmation} disabled={busy} onChange={e => setRemove(old => old ? { ...old, confirmation: e.target.value } : null)}/></label><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setRemove(null)}>Cancel</Button><Button variant="destructive" disabled={busy || q.isFetching || q.isError || remove.confirmation !== remove.original.code} onClick={() => void applyDefinition({ action: "delete", ...remove })}>{busy ? "Deleting…" : "Delete currency"}</Button></div></div>}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">Keep currencies used by historical records enabled. Exchange rate management remains in Firefly III.</p>
    </>}
    {notice && <p role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-destructive" : "text-foreground"}`}>{notice.text}</p>}
  </Card>;
}
