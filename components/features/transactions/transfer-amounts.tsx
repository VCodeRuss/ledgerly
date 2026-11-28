import { AccountValue } from "../accounts/shared";
import { transferLegs } from "@/lib/firefly/transfer-model";
import type { TransactionSplit } from "@/lib/firefly/mappers";

export function TransferAmounts({ split }: { split: TransactionSplit }) {
  const {sent, received, hasForeign} = transferLegs(split);
  if (!hasForeign) return <AccountValue value={sent.value} currency={sent.currency}/>;
  return <div className="space-y-1 text-right">
    <div><span className="block text-xs text-muted-foreground">Sent · {sent.currency.code??"Unknown"}</span><AccountValue value={sent.value} currency={sent.currency}/></div>
    <div><span className="block text-xs text-muted-foreground">Received · {received.currency.code??"Unknown"}</span><AccountValue value={received.value} currency={received.currency}/></div>
  </div>;
}
