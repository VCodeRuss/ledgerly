import { open, readFile } from "node:fs/promises";
import type { ExecutionRecord } from "./reconciliation-execution";

export type SavedFlagOperation = { binding: string; record: ExecutionRecord };
/** Reserve once using exclusive creation. A failed/partial reservation must not
 * be removed or reused automatically. Never store a token or raw credentials. */
export async function reserveFlagOperation(file: string, saved: object): Promise<boolean> {
  const handle = await open(file, "wx", 0o600);
  try { await handle.writeFile(JSON.stringify(saved), "utf8"); await handle.sync(); }
  finally { await handle.close(); }
  return true;
}
export async function readFlagOperation(file: string): Promise<SavedFlagOperation> {
  return JSON.parse(await readFile(file, "utf8")) as SavedFlagOperation;
}
