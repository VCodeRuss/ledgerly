import { createBatchReader } from "./reconciliation-batch-reader";
import { createBatchExecution } from "./reconciliation-batch-execution";
import { createMinimalBatchTransport } from "./reconciliation-batch-transport";

/** Production-path composition, not a public route or an enablement decision.
 * The server must supply authenticated credentials, private provisioned store,
 * current eligibility and cooperative mutation locking before exposing writes.
 * This composition never falls back to a full-group financial PUT. */
export function createProductionBatchExecution(options: {
  session: { base: string; token: string };
  store: Parameters<typeof createBatchExecution>[0];
  ownerSecret: string;
  enabled: () => boolean;
  transport?: typeof fetch;
}) {
  const { session, store, ownerSecret, enabled, transport = fetch } = options;
  const reader = createBatchReader(session, ownerSecret, transport, "identity");
  const canSend = () => process.env.DEMO !== "1" && enabled();
  const writer = createMinimalBatchTransport({ session, enabled: canSend, transport });
  const engine = createBatchExecution({ ...store, productionStorage: true }, { read: reader.read, sendMinimal: writer, canSend });
  return { collect: reader.collect, authenticate: reader.authenticate, engine };
}
