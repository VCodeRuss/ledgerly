import type { TransactionSplit } from "./mappers";
import { isCashAccount } from "./accounts-model";

// Firefly III's API returns the cash account's stored name; its own interface shows "(cash)".
export function splitAccountName(split: TransactionSplit, side: "source" | "destination"): string | null {
  if (isCashAccount(side === "source" ? split.sourceType : split.destinationType)) return "(cash)";
  return split[side].name ?? null;
}
