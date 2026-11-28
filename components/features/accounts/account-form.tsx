"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { useId, useRef, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { accountFormSchema, accountGroup, localDay, type AccountForm } from "@/lib/firefly/accounts-model";
import { AccountApiError, createAccount, loadCurrencies, updateAccount } from "@/lib/firefly/accounts-api";
import type { Account } from "@/lib/firefly/mappers";

function Field({ label, id, error, children }: { label: string; id: string; error?: string; children: ReactNode }) {
  return <div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label>{children}{error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}</div>;
}
export function AccountFormSheet({ account, onSaved }: { account?: Account; onSaved: (account: Account) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const cache = useQueryClient();
  const currencies = useQuery({ queryKey: ["currencies"], queryFn: ({ signal }) => loadCurrencies(signal), enabled: !account });
  const form = useForm<AccountForm>({ defaultValues: { name: account?.name ?? "", type: accountGroup(account?.type ?? "asset") ?? "asset", currency_code: account?.currency.code ?? "", account_role: "defaultAsset", monthly_payment_date: "", opening_balance: "0", opening_balance_date: localDay(), liability_type: "loan", liability_direction: "debit", interest: "0", interest_period: "yearly", notes: account?.notes ?? "", include_net_worth: account?.includeNetWorth ?? true } });
  const type = useWatch({ control: form.control, name: "type" });
  const role = useWatch({ control: form.control, name: "account_role" });
  const mutation = useMutation({ mutationFn: (v: AccountForm) => account ? updateAccount(account, { name: v.name.trim(), ...(v.notes !== (account.notes ?? "") ? { notes: v.notes || null } : {}), ...(accountGroup(account.type) === "asset" || accountGroup(account.type) === "liability" ? { include_net_worth: v.include_net_worth } : {}) }) : createAccount(v),
    onSuccess: async saved => { await cache.invalidateQueries(); ref.current?.close(); onSaved(saved); },
    onError: error => { if (error instanceof AccountApiError) for (const [key] of Object.entries(error.fields)) if (key in form.getValues()) form.setError(key as keyof AccountForm, { message: userErrorMessage({status:422}) }); },
  });
  const errors = form.formState.errors;
  const control = (key: keyof AccountForm) => ({ id: `${id}-${key}`, "aria-invalid": !!errors[key], "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined, ...form.register(key) });
  const field = (key: keyof AccountForm, label: string, child: ReactNode) => <Field id={`${id}-${key}`} label={label} error={errors[key]?.message}>{child}</Field>;
  const open = () => {
    form.reset(); mutation.reset();
    if (!account) form.setValue("currency_code", currencies.data?.find(c => c.primary)?.code ?? currencies.data?.[0]?.code ?? "");
    ref.current?.showModal();
  };
  function submit(v: AccountForm) {
    form.clearErrors(); mutation.reset();
    if (account) {
      if (!v.name.trim() || v.name.trim().length > 255) { form.setError("name", { message: "Enter a name of 1–255 characters." }); return; }
      mutation.mutate(v); return;
    }
    const parsed = accountFormSchema.safeParse(v);
    if (!parsed.success) { for (const issue of parsed.error.issues) form.setError(issue.path[0] as keyof AccountForm, { message: issue.message }); return; }
    mutation.mutate(parsed.data);
  }
  return <>
    <Button variant={account ? "outline" : "default"} onClick={open}>{account ? <Pencil /> : <Plus />}{account ? "Edit account" : "New account"}</Button>
    <dialog ref={ref} aria-labelledby={`${id}-title`} onCancel={e => { if (mutation.isPending) e.preventDefault(); }} className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-6 text-foreground shadow-card sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-dvh sm:w-[480px] sm:rounded-none sm:border-y-0 sm:border-r-0">
      <header className="flex items-start justify-between gap-4"><div><h2 id={`${id}-title`} className="text-xl font-semibold">{account ? "Edit account" : "Create an account"}</h2><p className="mt-2 text-sm text-muted-foreground">{account ? "Update account details without changing its currency or existing transactions." : "Choose an account type and currency."}</p></div><Button variant="ghost" size="icon" disabled={mutation.isPending} aria-label="Close" onClick={() => ref.current?.close()}><X /></Button></header>
      <form noValidate onSubmit={form.handleSubmit(submit)} className="mt-6 space-y-5">
        {field("name", "Account name", <Input placeholder="e.g. Everyday checking" {...control("name")} />)}
        {!account && <>
          {field("type", "Account type", <Select {...control("type")}><option value="asset">Asset</option><option value="expense">Expense</option><option value="revenue">Revenue</option><option value="liability">Liability</option></Select>)}
          {field("currency_code", "Currency", <Select disabled={currencies.isPending || currencies.isError} {...control("currency_code")}><option value="">Choose currency</option>{currencies.data?.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</Select>)}
          {currencies.isPending && <p role="status" className="text-xs text-muted-foreground">Loading enabled currencies…</p>}
          {currencies.isError && <Button variant="outline" onClick={() => currencies.refetch()}>Retry loading currencies</Button>}
          {type === "asset" && <>{field("account_role", "Account role", <Select {...control("account_role")}><option value="defaultAsset">Checking / general</option><option value="savingAsset">Savings</option><option value="sharedAsset">Shared</option><option value="cashWalletAsset">Cash wallet</option><option value="ccAsset">Credit card</option></Select>)}{role === "ccAsset" && field("monthly_payment_date", "Monthly payment date", <Input type="date" {...control("monthly_payment_date")} />)}</>}
          {type === "liability" && <>
            {field("liability_type", "Liability type", <Select {...control("liability_type")}><option value="loan">Loan</option><option value="debt">Debt</option><option value="mortgage">Mortgage</option></Select>)}
            {field("liability_direction", "Direction", <Select {...control("liability_direction")}><option value="debit">I owe money</option><option value="credit">Someone owes me</option></Select>)}
            {field("interest", "Interest (%)", <Input inputMode="decimal" {...control("interest")} />)}
            {field("interest_period", "Interest period", <Select {...control("interest_period")}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="half-year">Half-yearly</option><option value="yearly">Yearly</option></Select>)}
          </>}
          {(type === "asset" || type === "liability") && <>{field("opening_balance", "Opening balance", <Input inputMode="decimal" {...control("opening_balance")} />)}{field("opening_balance_date", "Opening balance date", <Input type="date" {...control("opening_balance_date")} />)}</>}
        </>}
        {field("notes", "Notes (optional)", <textarea rows={3} className="w-full rounded-md border border-input bg-card p-3 text-sm" {...control("notes")} />)}
        {(type === "asset" || type === "liability") && <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-4 accent-primary" {...form.register("include_net_worth")} /> Include in net worth</label>}
        {mutation.isError && <div role="alert" className="rounded-lg bg-destructive-surface p-3 text-sm text-destructive">{userErrorMessage(mutation.error, "write")}</div>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={mutation.isPending} onClick={() => ref.current?.close()}>Cancel</Button><Button type="submit" disabled={mutation.isPending || (!account && (currencies.isPending || currencies.isError || !currencies.data?.length))}>{mutation.isPending ? "Saving…" : account ? "Save changes" : "Create account"}</Button></footer>
      </form>
    </dialog>
  </>;
}
