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
  return accountTypes.map(type => ({ type, items: items.filter(item => accountGroup(item.type) === type) }));
}
export const accountFormSchema = z.object({
  name: z.string().trim().min(1, "Enter an account name.").max(255),
  type: z.enum(accountTypes),
  currency_code: z.string().regex(/^[A-Z]{3}$/, "Select a currency."),
  account_role: z.enum(["defaultAsset", "savingAsset", "sharedAsset", "cashWalletAsset", "ccAsset"]),
  monthly_payment_date: z.string(),
  opening_balance: z.string().regex(/^-?\d+(?:\.\d+)?$/, "Enter a decimal amount, such as 100.00."),
  opening_balance_date: z.string(),
  liability_type: z.enum(["loan", "debt", "mortgage"]),
  liability_direction: z.enum(["debit", "credit"]),
  interest: z.string().regex(/^\d+(?:\.\d+)?$/, "Enter a non-negative decimal percentage."),
  interest_period: z.enum(["daily", "weekly", "monthly", "quarterly", "half-year", "yearly"]),
  notes: z.string(), include_net_worth: z.boolean(),
}).superRefine((v, ctx) => {
  if ((v.type === "asset" || v.type === "liability") && !/^\d{4}-\d{2}-\d{2}$/.test(v.opening_balance_date)) ctx.addIssue({ code: "custom", path: ["opening_balance_date"], message: "Choose an opening date." });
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
  return { name: v.name, type: v.type, currency_code: v.currency_code, ...(v.notes ? { notes: v.notes } : {}), active: true,
    include_net_worth: (v.type === "asset" || v.type === "liability") && v.include_net_worth,
    ...((v.type === "asset" || v.type === "liability") ? { opening_balance: decimalString(v.opening_balance), opening_balance_date: `${v.opening_balance_date}T00:00:00` } : {}),
    ...(v.type === "asset" ? { account_role: v.account_role, ...(v.account_role === "ccAsset" ? { credit_card_type: "monthlyFull" as const, monthly_payment_date: `${v.monthly_payment_date}T00:00:00` } : {}) } : {}),
    interest: decimalString(v.type === "liability" ? v.interest : "0"),
    ...(v.type === "liability" ? { liability_type: v.liability_type, liability_direction: v.liability_direction, interest_period: v.interest_period } : {}),
  };
}
export function updateAccountBody(account: Account, changes: { name?: string; notes?: string | null; active?: boolean; include_net_worth?: boolean }) {
  const type = accountGroup(account.type);
  if (!type) throw new Error("Unsupported account type.");
  // v6.7.8 UpdateRequest makes type optional; sending it would trigger role/liability requirements and may modify the account type.
  const includeNetWorth = changes.include_net_worth ?? account.includeNetWorth;
  if (includeNetWorth === null) throw new Error("The account net-worth setting is unavailable. Refresh the account before updating it.");
  return { name: account.name, active: account.active !== false, ...changes, include_net_worth: includeNetWorth };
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
