"use client";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { loadOrderOptions, saveAccountOrder } from "@/lib/firefly/account-order-api";
import type { Account } from "@/lib/firefly/mappers";

function OrderEditor({ account, close, onSaved }: { account: Account; close: () => void; onSaved: (actual: number, requested: number) => void }) {
  const id = useId();
  const cache = useQueryClient();
  const [requested, setRequested] = useState("");
  const options = useQuery({ queryKey: ["accounts", "order-options", account.id, account.order], queryFn: ({ signal }) => loadOrderOptions(account, signal), staleTime: 0 });
  const selected = options.data?.find(option => String(option.value) === requested);
  const mutation = useMutation({ mutationFn: (order: number) => saveAccountOrder(account, order), retry: false,
    onSuccess: async (saved, order) => {
      await cache.invalidateQueries();
      const actual = cache.getQueryData<Account>(["accounts", account.id])?.order ?? saved.order;
      if (actual !== null) onSaved(actual, order);
      close();
    },
    onError: async () => { await cache.invalidateQueries(); },
  });
  const available = options.data?.filter(option => option.value !== account.order) ?? [];
  return <div className="space-y-3 rounded-lg border border-border p-3">
    <p className="text-sm text-muted-foreground">Choose an existing position. Firefly III may renumber other accounts when you save.</p>
    {options.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading positions…</p> : options.isError ? <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{userErrorMessage(options.error)}</p><Button variant="outline" onClick={() => void options.refetch()}>Try again</Button></div> : available.length === 0 ? <p className="text-sm text-muted-foreground">No other positions are available.</p> : <>
      <label htmlFor={id} className="block text-sm font-medium">Account position</label>
      <Select id={id} value={requested} disabled={mutation.isPending || mutation.isError} onChange={event => setRequested(event.target.value)}><option value="">Choose a position</option>{available.map(option => <option key={option.value} value={option.value}>{option.value} — {option.label}</option>)}</Select>
    </>}
    {mutation.isError && <p role="alert" className="text-sm text-destructive">{userErrorMessage(mutation.error, "write")} Close and reopen this editor before another attempt.</p>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={mutation.isPending} onClick={close}>Cancel</Button><Button disabled={!selected || selected.value === account.order || options.isFetching || options.isError || mutation.isPending || mutation.isError} onClick={() => { if (selected) mutation.mutate(selected.value); }}>{mutation.isPending ? "Saving…" : "Save position"}</Button></div>
  </div>;
}
export function AccountOrder({ account, demo }: { account: Account; demo: boolean }) {
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  if (account.order === null) return null;
  return <div className="space-y-2 border-t border-border pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted-foreground">Current position</p><p className="text-sm font-medium tabular-nums">{account.order}</p></div>
    {!demo && account.active === true && <>{editing ? <OrderEditor account={account} close={() => setEditing(false)} onSaved={(actual, requested) => setNotice(actual === requested ? `Position saved: ${actual}.` : `Firefly III saved position ${actual} instead of ${requested}. The list uses the saved order.`)} /> : <Button variant="outline" className="w-full" onClick={() => { setNotice(""); setEditing(true); }}>Change position</Button>}</>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {account.active === false && <p className="text-xs text-muted-foreground">Restore this account before changing its position.</p>}
  </div>;
}
