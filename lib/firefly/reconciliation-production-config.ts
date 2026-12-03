import { lstat, open, realpath, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { batchUuid } from "./reconciliation-batch-gate";
import { syncBatchDirectory } from "./reconciliation-batch-store";
import { upstreamBase } from "./config";

const fail = (): never => { throw new Error("Reconciliation configuration or mutation lock unavailable"); };
const hex = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export function productionBatchRequested() { return process.env.DEMO !== "1" && process.env.LEDGERLY_BATCH_PRODUCTION === "1"; }
export function productionBatchConfig() {
  if (!productionBatchRequested() || process.env.LEDGERLY_BATCH_DISPOSABLE === "1" || process.env.LEDGERLY_RECONCILIATION_DISPOSABLE === "1") return fail();
  const checkpointDirectory = process.env.LEDGERLY_BATCH_CHECKPOINT_DIRECTORY;
  const directory = process.env.LEDGERLY_BATCH_DIRECTORY, storeId = process.env.LEDGERLY_BATCH_STORE_ID, secret = process.env.LEDGERLY_BATCH_STORE_SECRET, ownerSecret = process.env.LEDGERLY_SESSION_SECRET;
  if (!checkpointDirectory || !isAbsolute(checkpointDirectory) || !directory || !isAbsolute(directory) || !batchUuid(storeId) || !hex(secret) || !hex(ownerSecret) || secret === ownerSecret) return fail();
  return { store: { directory, checkpointDirectory, storeId, secret }, ownerSecret, base: upstreamBase() };
}
/** Cross-process cooperative lock across Ledgerly writes, NOT external Firefly clients.
 * Hold from before proxy preflight / batch confirmation through response or independent readback.
 * Never steal a lock. An abandoned lock requires operator diagnosis. */
export async function withLedgerlyMutationLock<T>(directory: string, work: () => Promise<T>): Promise<T> {
  if (!isAbsolute(directory)) return fail();
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink()) return fail();
  const dir = await realpath(directory), lock = join(dir, "ledgerly-mutation.lock");
  const handle = await open(lock, "wx", 0o600);
  try { await handle.sync(); await syncBatchDirectory(dir); return await work(); }
  finally { await handle.close(); await unlink(lock); await syncBatchDirectory(dir); }
}
