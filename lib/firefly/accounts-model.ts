import type { Account, Transaction } from "./mappers";
import { decimalString } from "../money/value";
import { negateDecimal, absoluteDecimal } from "../money/decimal";
import Decimal from "decimal.js";
import { z } from "zod";
import { transferAccountLeg } from "./transfer-model";

export const accountTypes = ["asset", "expense", "revenue", "liability"] as const;
export type AccountType = typeof accountTypes[number];
export const accountLabels: Record<AccountType, string> = { asset: "Assets", expense: "Expenses", revenue: "Revenue", liability: "Liabilities" };
export function accountGroup(type: string): AccountType | null {
  if (["asset", "cash"].includes(type)) return "asset";
  if (["liability", "liabilities", "loan", "debt", "mortgage"].includes(type)) return "liability";
  if (type === "expense" || type === "revenue") return type;
  return null;
}
export function groupAccounts(items: Account[]) {
  return accountTypes.map(type => {
    const grouped = items.filter(item => accountGroup(item.type) === type);
    return { type, items: type === "asset" || type === "liability" ? grouped.sort(compareAccountOrder) : grouped };
  });
}
// Native positions are not immutable IDs. Firefly can renumber them on status or order writes.
export function compareAccountOrder(a: Account, b: Account) {
  if (a.order !== b.order) {
    if (a.order === null) return 1;
    if (b.order === null) return -1;
    return a.order - b.order;
  }
  return a.order === null ? 0 : a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}
export function canOrderAccount(account: Account) {
  return account.active === true && account.order !== null && (account.type === "asset" || (accountGroup(account.type) === "liability" && isLiabilityType(account.liabilityType)));
}
export function accountOrderOptions(account: Account, accounts: Account[]) {
  if (!canOrderAccount(account)) return [];
  // Only use positions actually reported in the same native account type. Do not infer a range.
  const peers = accounts.filter(a => canOrderAccount(a) && a.type === account.type && (accountGroup(a.type) !== "liability" || a.liabilityType === account.liabilityType));
  if (!peers.some(a => a.id === account.id && a.order === account.order)) return [];
  const positions = new Map<number, string[]>();
  for (const peer of peers) {
    if (peer.order === null) continue;
    const names = positions.get(peer.order) ?? [];
    names.push(peer.name);
    positions.set(peer.order, names);
  }
  return [...positions].sort(([a], [b]) => a-b).map(([value, names]) => ({ value, label: names.sort((a,b) => a.localeCompare(b)).join(", ") }));
}
export function accountStatusMatches(account: Account, active: boolean) { return account.active === active; }
export const assetRoles = ["defaultAsset", "savingAsset", "sharedAsset", "cashWalletAsset", "ccAsset"] as const;
export type AssetRole = typeof assetRoles[number];
export const assetRoleLabels: Record<AssetRole, string> = { defaultAsset: "Checking / general", savingAsset: "Savings", sharedAsset: "Shared", cashWalletAsset: "Cash wallet", ccAsset: "Credit card" };
export function isAssetRole(role: unknown): role is AssetRole { return assetRoles.some(value => value === role); }
export const liabilityTypes = ["loan", "debt", "mortgage"] as const;
export const interestPeriods = ["daily", "weekly", "monthly", "quarterly", "half-year", "yearly"] as const;
export const liabilityTypeLabels: Record<typeof liabilityTypes[number], string> = {loan:"Loan", debt:"Debt", mortgage:"Mortgage"};
export const interestPeriodLabels: Record<typeof interestPeriods[number], string> = {daily:"Daily",weekly:"Weekly",monthly:"Monthly",quarterly:"Quarterly","half-year":"Half-yearly",yearly:"Yearly"};
export function isLiabilityType(value: unknown): value is typeof liabilityTypes[number] { return liabilityTypes.some(v=>v===value); }
export function isInterestPeriod(value: unknown): value is typeof interestPeriods[number] { return interestPeriods.some(v=>v===value); }
export function isLiabilityDirection(value: unknown): value is "debit" | "credit" { return value === "debit" || value === "credit"; }
const decimalPattern = /^-?\d+(?:\.\d+)?$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const assetFields = {
  iban: z.string().optional(), bic: z.string().optional(), account_number: z.string().optional(),
  virtual_balance: z.string().optional(),
};
export const accountFormSchema = z.object({
  name: z.string().trim().min(1, "Enter an account name.").max(255),
  type: z.enum(accountTypes),
  currency_code: z.string().regex(/^[A-Z]{3}$/, "Select a currency."),
  account_role: z.enum([...assetRoles, ""] as const),
  active: z.boolean().optional(),
  ...assetFields,
  monthly_payment_date: z.string(),
  opening_balance: z.string().regex(/^-?\d+(?:\.\d+)?$/, "Enter a decimal amount, such as 100.00."),
  opening_balance_date: z.string(),
  liability_type: z.enum([...liabilityTypes, ""] as const),
  liability_direction: z.enum(["debit", "credit", ""]),
  interest: z.string().regex(/^\d+(?:\.\d+)?$/, "Enter a non-negative decimal percentage."),
  interest_period: z.enum([...interestPeriods, ""] as const),
  notes: z.string(), include_net_worth: z.boolean(),
}).superRefine((v, ctx) => {
  if ((v.type === "asset" || v.type === "liability") && !/^\d{4}-\d{2}-\d{2}$/.test(v.opening_balance_date)) ctx.addIssue({ code: "custom", path: ["opening_balance_date"], message: "Choose an opening date." });
  if (v.type === "liability") {
    if (!isLiabilityType(v.liability_type)) ctx.addIssue({code:"custom",path:["liability_type"],message:"Choose a liability type."});
    if (!isLiabilityDirection(v.liability_direction)) ctx.addIssue({code:"custom",path:["liability_direction"],message:"Choose a direction."});
    if (!isInterestPeriod(v.interest_period)) ctx.addIssue({code:"custom",path:["interest_period"],message:"Choose an interest period."});
    if (!/^\d+(?:\.\d+)?$/.test(v.opening_balance)) ctx.addIssue({code:"custom",path:["opening_balance"],message:"Enter a non-negative opening amount; direction determines its sign."});
  }
  if (v.type === "asset" && !isAssetRole(v.account_role)) ctx.addIssue({ code: "custom", path: ["account_role"], message: "Choose an account role." });
  if (v.type === "asset" && v.virtual_balance && !decimalPattern.test(v.virtual_balance)) ctx.addIssue({ code: "custom", path: ["virtual_balance"], message: "Enter a decimal amount, such as 100.00." });
  if (v.type === "asset" && v.account_role === "ccAsset" && !/^\d{4}-\d{2}-\d{2}$/.test(v.monthly_payment_date)) ctx.addIssue({ code: "custom", path: ["monthly_payment_date"], message: "Choose a monthly payment date." });
});
export type AccountForm = z.infer<typeof accountFormSchema>;
export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function historyDays(today: string) {
  const end = new Date(`${today}T12:00:00Z`);
  return [28, 21, 14, 7, 0].map(offset => { const date = new Date(end); date.setUTCDate(date.getUTCDate() - offset); return date.toISOString().slice(0, 10); });
}
export function createAccountBody(v: AccountForm) {
  if (v.type === "asset" && !isAssetRole(v.account_role)) throw new Error("Choose an account role.");
  const liability = v.type === "liability";
  if (liability && (!isLiabilityType(v.liability_type) || !isLiabilityDirection(v.liability_direction) || !isInterestPeriod(v.interest_period) || !/^\d+(?:\.\d+)?$/.test(v.opening_balance))) throw new Error("Choose valid liability details and a non-negative opening amount.");
  return { name: v.name, type: v.type, currency_code: v.currency_code, ...(v.notes ? { notes: v.notes } : {}), active: v.type === "asset" ? (v.active ?? true) : true,
    include_net_worth: (v.type === "asset" || v.type === "liability") && v.include_net_worth,
    ...((v.type === "asset" || v.type === "liability") ? { opening_balance: decimalString(v.opening_balance), opening_balance_date: `${v.opening_balance_date}T00:00:00` } : {}),
    ...(v.type === "asset" ? { account_role: v.account_role as AssetRole,
      ...(v.iban?.trim() ? { iban: v.iban.trim() } : {}), ...(v.bic?.trim() ? { bic: v.bic.trim() } : {}),
      ...(v.account_number?.trim() ? { account_number: v.account_number.trim() } : {}),
      ...(v.virtual_balance ? { virtual_balance: decimalString(v.virtual_balance) } : {}),
      ...(v.account_role === "ccAsset" ? { credit_card_type: "monthlyFull" as const, monthly_payment_date: `${v.monthly_payment_date}T00:00:00` } : {}) } : {}),
    interest: decimalString(v.type === "liability" ? v.interest : "0"),
    ...(v.type === "liability" ? { liability_type: v.liability_type as typeof liabilityTypes[number], liability_direction: v.liability_direction as "debit" | "credit", interest_period: v.interest_period as typeof interestPeriods[number] } : {}),
  };
}
// Never send order in metadata edits; use the separate native order workflow.
export type AccountChanges = { name?: string; notes?: string | null; active?: boolean; include_net_worth?: boolean; account_role?: AssetRole; credit_card_type?: "monthlyFull"; monthly_payment_date?: string; iban?: string | null; bic?: string | null; account_number?: string | null; virtual_balance?: string; liability_type?: typeof liabilityTypes[number]; interest?: string; interest_period?: typeof interestPeriods[number] };
export function accountFormDefaults(account?: Account): AccountForm {
  return { name: account?.name ?? "", type: accountGroup(account?.type ?? "asset") ?? "asset", currency_code: account?.currency.code ?? "", account_role: account ? (isAssetRole(account.role) ? account.role : "") : "defaultAsset", monthly_payment_date: account?.monthlyPaymentDate?.slice(0, 10) ?? "", opening_balance: "0", opening_balance_date: localDay(), liability_type: account && accountGroup(account.type) === "liability" ? (isLiabilityType(account.liabilityType) ? account.liabilityType : "") : "loan", liability_direction: account && accountGroup(account.type) === "liability" ? (isLiabilityDirection(account.liabilityDirection) ? account.liabilityDirection : "") : "debit", interest: account && accountGroup(account.type) === "liability" ? account.interest ?? "" : "0", interest_period: account && accountGroup(account.type) === "liability" ? (isInterestPeriod(account.interestPeriod) ? account.interestPeriod : "") : "yearly", notes: account?.notes ?? "", include_net_worth: account?.includeNetWorth ?? true, iban: account?.iban ?? "", bic: account?.bic ?? "", account_number: account?.accountNumber ?? "", active: account?.active ?? true, virtual_balance: account?.virtualBalance ?? "" };
}
export function prepareAccountEdit(account: Account, v: AccountForm): { changes: AccountChanges; errors: Partial<Record<keyof AccountForm, string>> } {
  const initial = accountFormDefaults(account);
  const changes: AccountChanges = {};
  const errors: Partial<Record<keyof AccountForm, string>> = {};
  const name = v.name.trim();
  if (!name || name.length > 255) errors.name = "Enter a name of 1–255 characters.";
  else if (v.name !== initial.name) changes.name = name;
  if (v.notes !== initial.notes) changes.notes = v.notes || null;
  const group = accountGroup(account.type);
  if ((group === "asset" || group === "liability") && v.include_net_worth !== initial.include_net_worth) changes.include_net_worth = v.include_net_worth;
  if (group === "liability") {
    if (v.liability_type !== initial.liability_type) {
      if (isLiabilityType(v.liability_type)) changes.liability_type = v.liability_type;
      else errors.liability_type = "Choose a liability type.";
    }
    if (v.interest !== initial.interest) {
      if (/^\d+(?:\.\d+)?$/.test(v.interest)) changes.interest = decimalString(v.interest);
      else errors.interest = "Enter a non-negative decimal percentage; use 0 for no interest.";
    }
    if (v.interest_period !== initial.interest_period) {
      if (isInterestPeriod(v.interest_period)) changes.interest_period = v.interest_period;
      else errors.interest_period = "Choose an interest period.";
    }
    // Direction is absent from AccountUpdate. Opening-balance edits returned HTTP 500 on 6.7.8.
    if (v.liability_direction !== initial.liability_direction) errors.liability_direction = "Direction cannot be changed here.";
    return { changes, errors };
  }
  if (group !== "asset") return { changes, errors };
  for (const field of ["iban", "bic", "account_number"] as const) {
    const value = v[field] ?? "";
    if (value !== initial[field]) changes[field] = value.trim() || null;
  }
  const virtual = v.virtual_balance ?? "";
  if (virtual !== initial.virtual_balance) {
    if (!decimalPattern.test(virtual)) errors.virtual_balance = "Enter a decimal amount; use 0 to reset the virtual balance.";
    else changes.virtual_balance = decimalString(virtual);
  }
  const roleChanged = v.account_role !== initial.account_role;
  if (roleChanged) {
    if (isAssetRole(v.account_role)) changes.account_role = v.account_role;
    else errors.account_role = "Choose an account role.";
  }
  if (v.account_role === "ccAsset" && (roleChanged || v.monthly_payment_date !== initial.monthly_payment_date)) {
    if (!datePattern.test(v.monthly_payment_date)) errors.monthly_payment_date = "Choose a monthly payment date.";
    else {
      changes.account_role = "ccAsset";
      changes.credit_card_type = "monthlyFull";
      changes.monthly_payment_date = `${v.monthly_payment_date}T00:00:00`;
    }
  }
  return { changes, errors };
}
export function updateAccountBody(account: Account, changes: AccountChanges) {
  const type = accountGroup(account.type);
  if (!type) throw new Error("Unsupported account type.");
  // v6.7.8 UpdateRequest makes type optional; sending it would trigger role/liability requirements and may modify the account type.
  const includeNetWorth = changes.include_net_worth ?? account.includeNetWorth;
  if (includeNetWorth === null) throw new Error("The account net-worth setting is unavailable. Refresh the account before updating it.");
  const active = changes.active ?? account.active;
  if (active === null) throw new Error("The account status is unavailable. Refresh the account before updating it.");
  return { name: account.name, active, ...changes, include_net_worth: includeNetWorth };
}
export function accountActivity(groups: Transaction[], id: string, native?: Account["currency"]) {
  return groups.flatMap(group => group.splits.flatMap((split, index) => {
    const incoming = split.destination.id === id;
    const outgoing = split.source.id === id;
    if (!incoming && !outgoing) return [];
    const leg = split.type === "transfer" ? transferAccountLeg(split, outgoing, native) : { value: split.amount, currency: split.currency };
    const value = incoming && outgoing || leg.value === null ? null : outgoing ? negateDecimal(absoluteDecimal(leg.value)) : absoluteDecimal(leg.value);
    return [{ key: `${group.id}-${split.journalId ?? index}`, date: split.date, description: split.description, category: split.category.name, currency: leg.currency, value, other: outgoing ? split.destination.name : split.source.name }];
  }));
}
export type HistoryPoint = { date: string; value: string };
// Only normalized chart coordinates are converted to JS numbers. Actual monetary values remain strings.
export function chartCoordinates(points: HistoryPoint[]) {
  if (!points.length) return [];
  const Exact = Decimal.clone({ precision: 120 });
  const values = points.map(p => new Exact(decimalString(p.value)));
  const low = Exact.min(...values), high = Exact.max(...values);
  return points.map((p, i) => ({ ...p, coordinate: low.eq(high) ? 500 : Number(values[i].minus(low).div(high.minus(low)).times(1000).toFixed(0)) }));
}

export type AccountPeriod = { start: string; end: string };
export function validAccountPeriod(period: AccountPeriod): boolean {
  const valid = (day: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const date = new Date(`${day}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === day;
  };
  return valid(period.start) && valid(period.end) && period.start <= period.end;
}
// Firefly can reject equal start/end query dates. Widen a single-day request only;
// keep the user's exact inclusive range for the display filter and pagination key.
export function accountActivityQueryPeriod(period?: AccountPeriod): AccountPeriod | undefined {
  if (!period || period.start !== period.end || !validAccountPeriod(period)) return period;
  const next = new Date(`${period.end}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const end = next.toISOString().slice(0,10);
  // Avoid emitting an expanded year outside the four-digit API date format.
  if (/^\d{4}-\d{2}-\d{2}$/.test(end)) return { start: period.start, end };
  const previous = new Date(`${period.start}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return { start: previous.toISOString().slice(0,10), end: period.end };
}
// The API returns transaction groups. Restrict displayed splits as well as the request dates.
export function activityInPeriod<T extends { date: string }>(rows: T[], period?: AccountPeriod): T[] {
  return period ? rows.filter(row => { const day = row.date.slice(0,10); return day >= period.start && day <= period.end; }) : rows;
}

// Dates are calendar dates in Firefly's own timezone, not UTC conversions of timestamps.
export function validBalanceDate(day: string, today: string): boolean {
  return validAccountPeriod({ start: day, end: day }) && day <= today;
}
export function datedBalance(account: Account, snapshot: Account, date: string): string | null {
  if (!account.currency.code || snapshot.id !== account.id || snapshot.currency.code !== account.currency.code ||
      snapshot.currentBalanceDate?.slice(0, 10) !== date) return null;
  return snapshot.currentBalance;
}
