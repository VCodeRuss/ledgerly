import type { Transaction, TransactionSplit } from "./mappers";
import { hasUniqueEditIds } from "./edit-preservation";
import { isCashAccount } from "./accounts-model";

export const ordinaryTransactionType = (type: string) => ["withdrawal", "deposit", "transfer"].includes(type);

// Firefly III's API returns the cash account's stored name; its own interface shows "(cash)".
export function splitAccountName(split: TransactionSplit, side: "source" | "destination"): string | null {
  if (isCashAccount(side === "source" ? split.sourceType : split.destinationType)) return "(cash)";
  return split[side].name ?? null;
}

// Accept display aliases without granting write eligibility to any of them.
export function transactionTypeLabel(type: string): string {
  switch (type.toLowerCase().replace(/[_-]/g, " ")) {
    case "withdrawal": return "Expense";
    case "deposit": return "Income";
    case "transfer": return "Transfer";
    case "opening balance": return "Opening balance";
    case "reconciliation": return "Reconciliation";
    case "liability credit": return "Liability credit";
    case "liability debit": return "Liability debit";
    default: return "Other accounting entry";
  }
}
export function liabilityMovement(split: TransactionSplit): boolean {
  return [split.sourceType, split.destinationType].some(type => ["liability", "liabilities", "loan", "debt", "mortgage"].includes(type?.toLowerCase() ?? ""));
}
export function groupMutationRestriction(group: Transaction): string | null {
  if (group.id.startsWith("pending-")) return "This transaction is still being saved.";
  if (group.splits.some(s => !ordinaryTransactionType(s.type))) return "Special accounting transactions are read-only here.";
  if (group.splits.some(s => s.reconciled === true)) return "Reconciled transaction groups are read-only here.";
  if (!hasUniqueEditIds(group.splits.map(s => s.journalId))) return "Transaction split identities are missing or ambiguous. No changes were submitted.";
  return null;
}
