import { createFireflyClient } from "./client";
import { loadAccount, loadAccounts, nextPage } from "./accounts-api";
import { loadTransaction } from "./transactions-api";
import { mapSingle, mapTransaction, type Account } from "./mappers";
import { eligibleLiabilityAsset, liabilityMovementBody, confirmsLiabilityMovement, movementError, type LiabilityMovement } from "./liability-movement";

export async function loadLiabilityAssets(account: Account, signal?: AbortSignal) {
  const assets: Account[] = [];
  for (let page=1; ; page++) {
    const result = await loadAccounts(page,signal);
    assets.push(...result.items.filter(a=>eligibleLiabilityAsset(account,a)));
    if (!nextPage(result)) break;
  }
  return assets;
}
// A preflight error means no write was attempted. Anything after POST starts is treated as uncertain until read-back confirms it.
export async function recordLiabilityMovement(account: Account, form: LiabilityMovement): Promise<{status:"confirmed"}|{status:"not-submitted";message:string}|{status:"unconfirmed"}> {
  let body: ReturnType<typeof liabilityMovementBody>;
  try {
    const [liability, asset] = await Promise.all([loadAccount(account.id),loadAccount(form.assetId)]);
    if (liability.id!==account.id || liability.liabilityDirection!==account.liabilityDirection || liability.currency.code!==account.currency.code || asset.id!==form.assetId) return {status:"not-submitted",message:"Account details changed. Close and reopen this form before recording a transaction."};
    const error = movementError(liability,asset,form);
    if (error) return {status:"not-submitted",message:error};
    body = liabilityMovementBody(liability,asset,form);
  } catch { return {status:"not-submitted",message:"Could not verify the accounts. No transaction was submitted. Refresh and try again."}; }
  try {
    const result = await createFireflyClient().POST("/v1/transactions",{body});
    if (!result.response.ok || !result.data) return {status:"unconfirmed"};
    const id = mapSingle(result.data,mapTransaction).id;
    const saved = await loadTransaction(id);
    return saved.id===id && confirmsLiabilityMovement(saved,body) ? {status:"confirmed"} : {status:"unconfirmed"};
  } catch { return {status:"unconfirmed"}; }
}
