import { AccountDetail } from "@/components/features/accounts/account-detail";
import { notFound } from "next/navigation";
import { reconciliationUndoDigest, reconciliationTestScope } from "@/lib/firefly/reconciliation-test-gate";
import { batchTestScope } from "@/lib/firefly/reconciliation-batch-gate";
import { productionBatchConfig, productionBatchRequested } from "@/lib/firefly/reconciliation-production-config";
import { publicBase, upstreamBase } from "@/lib/firefly/config";
export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const demo = process.env.DEMO === "1";
  let nativeBase: string | null = null;
  if (!demo) { try { nativeBase = publicBase(); } catch { /* The preview remains read-only without a configured browser link. */ } }
  let flagTest = false;
  try { flagTest = reconciliationTestScope(process.env, upstreamBase())?.account === id; } catch { /* Disabled unless configured. */ }
  let batchTest = false;
  try { batchTest = !demo && batchTestScope(process.env, upstreamBase())?.accountId === id; } catch { /* Disabled unless configured. */ }
  let batchProduction = false;
  try { batchProduction = !demo && !!productionBatchConfig(); } catch { /* Explicitly provisioned and enabled only. */ }
  if (productionBatchRequested()) { flagTest = false; batchTest = false; }
  return <AccountDetail id={id} demo={demo} nativeBase={nativeBase} batchProduction={batchProduction} batchTest={batchTest} flagTest={flagTest} undoTest={flagTest && !!reconciliationUndoDigest(process.env)} />;
}

export const metadata = { title: 'Account details', description: 'View account balances and activity.' };
