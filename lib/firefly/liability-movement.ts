import type { Account, Transaction } from "./mappers";
import type { components } from "./generated/schema";
import { accountGroup, isCashAccount, isLiabilityDirection } from "./accounts-model";
import { compareDecimal, decimalString } from "../money/decimal";
import { transferAmountError } from "./transfer-model";

export const liabilityActions = { borrow: "Borrow money", repay: "Repay debt", lend: "Lend money", receive: "Receive repayment" } as const;
export type LiabilityAction = keyof typeof liabilityActions;
export type LiabilityMovement = { action: LiabilityAction; assetId: string; amount: string; date: string; description: string };
export function actionsFor(account: Account): LiabilityAction[] {
  if (accountGroup(account.type) !== "liability" || account.active !== true || !account.currency.code || !isLiabilityDirection(account.liabilityDirection)) return [];
  return account.liabilityDirection === "debit" ? ["borrow", "repay"] : ["lend", "receive"];
}
export function eligibleLiabilityAsset(liability: Account, asset: Account) {
  return accountGroup(asset.type) === "asset" && !isCashAccount(asset.type) && asset.active === true && asset.id !== liability.id && !!liability.currency.code && asset.currency.code === liability.currency.code && asset.currency.decimalPlaces === liability.currency.decimalPlaces;
}
export function movementError(liability: Account, asset: Account | undefined, form: LiabilityMovement): string | null {
  if (!actionsFor(liability).includes(form.action)) return "This action is not available for the current liability direction or status.";
  if (!asset || asset.id !== form.assetId || !eligibleLiabilityAsset(liability, asset)) return "Choose an active asset account in the same currency.";
  if (!/^[1-9]\d*$/.test(liability.id) || !/^[1-9]\d*$/.test(asset.id)) return "Account identifiers are unavailable. Refresh the accounts.";
  const amountError = transferAmountError(form.amount, liability.currency.decimalPlaces);
  if (amountError) return amountError;
  if (form.amount.length > 40) return "Enter a shorter amount.";
  const date = new Date(`${form.date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== form.date) return "Choose a valid date.";
  if (!form.description.trim() || form.description.trim().length > 1000) return "Enter a description of 1–1000 characters.";
  return null;
}
export function movementEndpoints(liability: Account, asset: Account, action: LiabilityAction) {
  const incoming = action === "borrow" || action === "receive";
  return { type: incoming ? "deposit" as const : "withdrawal" as const, source: incoming ? liability : asset, destination: incoming ? asset : liability };
}
export function liabilityMovementBody(liability: Account, asset: Account, form: LiabilityMovement): components["schemas"]["TransactionStore"] {
  const error = movementError(liability, asset, form);
  if (error) throw new Error(error);
  const {type, source, destination} = movementEndpoints(liability, asset, form.action);
  const d = new Date(`${form.date}T12:00:00`);
  const offset = -d.getTimezoneOffset();
  const date = `${form.date}T12:00:00${offset<0?"-":"+"}${String(Math.floor(Math.abs(offset)/60)).padStart(2,"0")}:${String(Math.abs(offset)%60).padStart(2,"0")}`;
  return {error_if_duplicate_hash:true, apply_rules:false, fire_webhooks:false, transactions:[{type,date,amount:decimalString(form.amount),description:form.description.trim(),currency_code:liability.currency.code!,source_id:source.id,destination_id:destination.id}]};
}
export function confirmsLiabilityMovement(saved: Transaction, body: components["schemas"]["TransactionStore"]) {
  const expected = body.transactions[0];
  const actual = saved.splits[0];
  return saved.splits.length === 1 && !!actual && !!expected && actual.type === expected.type && actual.source.id === expected.source_id && actual.destination.id === expected.destination_id && actual.currency.code === expected.currency_code && compareDecimal(actual.amount, expected.amount) === 0 && actual.description === expected.description;
}
