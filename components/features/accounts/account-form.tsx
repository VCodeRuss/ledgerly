"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { useId, useRef, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { accountFormSchema, accountFormDefaults, assetRoles, assetRoleLabels, liabilityTypes, liabilityTypeLabels, interestPeriods, interestPeriodLabels, prepareAccountEdit, type AccountForm } from "@/lib/firefly/accounts-model";
import { AccountApiError, createAccount, loadCurrencies, updateAccount } from "@/lib/firefly/accounts-api";
import type { Account } from "@/lib/firefly/mappers";
import { AccountValue } from "./shared";
import { useDateLabels } from "@/lib/shell/display-context";

function Field({ label, id, error, children }: { label: string; id: string; error?: string; children: ReactNode }) {
  return <div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label>{children}{error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}</div>;
}
export function AccountFormSheet({ account, onSaved }: { account?: Account; onSaved: (account: Account) => void }) {
  const {dateLabel} = useDateLabels();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const cache = useQueryClient();
  const currencies = useQuery({ queryKey: ["currencies"], queryFn: ({ signal }) => loadCurrencies(signal), enabled: !account });
  const form = useForm<AccountForm>({ defaultValues: accountFormDefaults(account) });
  const editSnapshot = useRef<Account | undefined>(account);
  const type = useWatch({ control: form.control, name: "type" });
  const role = useWatch({ control: form.control, name: "account_role" });
  const virtual = useWatch({ control: form.control, name: "virtual_balance" });
  const mutation = useMutation({ mutationFn: (v: AccountForm) => {
    const original = editSnapshot.current;
    if (!original) return createAccount(v);
    const { changes, errors } = prepareAccountEdit(original, v);
    if (Object.keys(errors).length) throw new Error("Review the account fields before saving.");
    return Object.keys(changes).length ? updateAccount(original, changes) : Promise.resolve(original);
  },
    onSuccess: async saved => { await cache.invalidateQueries(); ref.current?.close(); onSaved(saved); },
    onError: error => { if (error instanceof AccountApiError) for (const [key] of Object.entries(error.fields)) if (key in form.getValues()) form.setError(key as keyof AccountForm, { message: userErrorMessage({status:422}) }); },
  });
  const errors = form.formState.errors;
  const control = (key: keyof AccountForm) => ({ id: `${id}-${key}`, "aria-invalid": !!errors[key], "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined, ...form.register(key) });
  const field = (key: keyof AccountForm, label: string, child: ReactNode) => <Field id={`${id}-${key}`} label={label} error={errors[key]?.message}>{child}</Field>;
  const open = () => {
    editSnapshot.current = account;
    form.reset(accountFormDefaults(account)); mutation.reset();
    if (!account) form.setValue("currency_code", currencies.data?.find(c => c.primary)?.code ?? currencies.data?.[0]?.code ?? "");
    ref.current?.showModal();
  };
  function submit(v: AccountForm) {
    form.clearErrors(); mutation.reset();
    if (account) {
      const { errors } = prepareAccountEdit(editSnapshot.current ?? account, v);
      for (const [key, message] of Object.entries(errors)) form.setError(key as keyof AccountForm, { message });
      if (Object.keys(errors).length) return;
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
      <form noValidate onSubmit={event => { void form.handleSubmit(submit)(event); }} className="mt-6 space-y-5">
        {field("name", "Account name", <Input placeholder="e.g. Everyday checking" {...control("name")} />)}
        {!account && <>
          {field("type", "Account type", <Select {...control("type")}><option value="asset">Asset</option><option value="expense">Expense</option><option value="revenue">Revenue</option><option value="liability">Liability</option></Select>)}
          {field("currency_code", "Currency", <Select disabled={currencies.isPending || currencies.isError} {...control("currency_code")}><option value="">Choose currency</option>{currencies.data?.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</Select>)}
          {currencies.isPending && <p role="status" className="text-xs text-muted-foreground">Loading enabled currencies…</p>}
          {currencies.isError && <Button variant="outline" onClick={() => currencies.refetch()}>Retry loading currencies</Button>}
        </>}
        {type === "liability" && <>
          {field("liability_type", "Liability type", <Select {...control("liability_type")}>{account && !liabilityTypes.some(v=>v===account.liabilityType) && <option value="">Unknown — leave unchanged</option>}{liabilityTypes.map(v=><option key={v} value={v}>{liabilityTypeLabels[v]}</option>)}</Select>)}
          {!account ? field("liability_direction", "Direction", <Select {...control("liability_direction")}><option value="debit">I owe money</option><option value="credit">Someone owes me</option></Select>) : <div className="rounded-lg border border-border p-3 text-sm"><p className="text-muted-foreground">Direction</p><p className="mt-1 font-medium">{account.liabilityDirection === "debit" ? "I owe money" : account.liabilityDirection === "credit" ? "Someone owes me" : "Not available"}</p><p className="mt-1 text-xs text-muted-foreground">Direction cannot be changed after creation in Ledgerly.</p></div>}
          {field("interest", "Interest (%)", <Input inputMode="decimal" placeholder={account ? "Not available" : "0"} {...control("interest")} />)}
          {field("interest_period", "Interest period", <Select {...control("interest_period")}>{account && !interestPeriods.some(v=>v===account.interestPeriod) && <option value="">Unknown — leave unchanged</option>}{interestPeriods.map(v=><option key={v} value={v}>{interestPeriodLabels[v]}</option>)}</Select>)}
          <p className="text-xs text-muted-foreground">Interest is informational. Firefly III does not calculate or post interest automatically.</p>
          {account && <section className="space-y-2 rounded-lg border border-border p-3 text-sm" aria-label="Opening balance"><p className="text-muted-foreground">Opening balance</p><AccountValue value={account.openingBalance} currency={account.currency}/><p>{account.openingBalanceDate ? dateLabel(account.openingBalanceDate.slice(0,10)) : "No opening date reported"}</p><p className="text-xs text-muted-foreground">Opening details are read-only after creation. Review any corrections in Firefly III.</p></section>}
        </>}
        {!account && (type === "asset" || type === "liability") && <>
          {field("opening_balance", type === "liability" ? "Opening amount" : "Opening balance", <Input inputMode="decimal" {...control("opening_balance")} />)}
          {type === "liability" && <p className="text-xs text-muted-foreground">Enter a positive amount for existing debt or money owed to you, or 0 if none. Firefly III sets the sign from the direction.</p>}
          {field("opening_balance_date", "Opening balance date", <Input type="date" {...control("opening_balance_date")} />)}
        </>}
        {type === "asset" && <>
          {field("account_role", "Account role", <Select {...control("account_role")}>{account && !assetRoles.some(value => value === account.role) && <option value="">Unknown — leave unchanged</option>}{assetRoles.map(value => <option key={value} value={value}>{assetRoleLabels[value]}</option>)}</Select>)}
          {role === "ccAsset" && field("monthly_payment_date", "Monthly payment date", <Input type="date" {...control("monthly_payment_date")} />)}
          {account?.role === "ccAsset" && role !== "ccAsset" && <p role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm">Changing from Credit card removes its payment details in Firefly III.</p>}
          <section aria-label="Bank details" className="space-y-4 rounded-lg border border-border p-4">
            <h3 className="text-sm font-semibold">Bank details <span className="font-normal text-muted-foreground">(optional)</span></h3>
            {field("account_number", "Account number", <Input autoComplete="off" spellCheck={false} {...control("account_number")} />)}
            {field("iban", "IBAN", <Input autoComplete="off" spellCheck={false} {...control("iban")} />)}
            {field("bic", "BIC", <Input autoComplete="off" spellCheck={false} {...control("bic")} />)}
          </section>
          {field("virtual_balance", "Virtual balance (optional)", <Input inputMode="decimal" placeholder="0.00" {...control("virtual_balance")} />)}
          <p className="text-xs leading-relaxed text-muted-foreground">A virtual balance changes the balance Firefly III reports without recording a transaction. Use 0 to reset it. Leave it unchanged for normal bookkeeping.</p>
          {account && (virtual ?? "") !== (account.virtualBalance ?? "") && <p role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm">Saving a different virtual balance can change this account’s reported balance.</p>}
        </>}
        {!account && type === "asset" && <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-4 accent-primary" {...form.register("active")} /> Active account</label>}
        {field("notes", "Notes (optional)", <textarea rows={3} className="w-full rounded-md border border-input bg-card p-3 text-sm" {...control("notes")} />)}
        {(type === "asset" || type === "liability") && <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-4 accent-primary" {...form.register("include_net_worth")} /> Include in net worth</label>}
        {mutation.isError && <div role="alert" className="rounded-lg bg-destructive-surface p-3 text-sm text-destructive">{userErrorMessage(mutation.error, "write")}</div>}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={mutation.isPending} onClick={() => ref.current?.close()}>Cancel</Button><Button type="submit" disabled={mutation.isPending || (!account && (currencies.isPending || currencies.isError || !currencies.data?.length))}>{mutation.isPending ? "Saving…" : account ? "Save changes" : "Create account"}</Button></footer>
      </form>
    </dialog>
  </>;
}
