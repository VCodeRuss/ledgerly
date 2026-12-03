// Disposable-only authorization. No production switch in this increment.
// The live harness must supply the exact synthetic scope and independent
// Docker/identity/fixture verification before starting the test application.
export function reconciliationTestScope(env: Record<string, string | undefined>, base: string) {
  if (env.DEMO === "1" || env.LEDGERLY_RECONCILIATION_DISPOSABLE !== "1" || base !== "http://localhost:18080") return null;
  const account = env.LEDGERLY_RECONCILIATION_ACCOUNT, group = env.LEDGERLY_RECONCILIATION_GROUP;
  const journal = env.LEDGERLY_RECONCILIATION_JOURNAL, user = env.LEDGERLY_RECONCILIATION_USER;
  const directory = env.LEDGERLY_RECONCILIATION_JOURNAL_DIR, prefix = env.LEDGERLY_RECONCILIATION_FIXTURE_PREFIX;
  const id = (v: string | undefined): v is string => typeof v === "string" && /^[1-9]\d{0,15}$/.test(v);
  if (!id(account) || !id(group) || !id(journal) || !id(user) || !directory || !prefix || !/^Parity M32 [a-f0-9]{12} /.test(prefix) || prefix.length !== 24) return null;
  return { account, group, journal, user, directory, prefix };
}

/** Independently enabled only after owner authorization and provenance checks. */
export function reconciliationUndoDigest(env: Record<string, string | undefined>): string | null {
  const digest = env.LEDGERLY_RECONCILIATION_APPLY_SHA256;
  return env.LEDGERLY_RECONCILIATION_UNDO_DISPOSABLE === "1" && typeof digest === "string" && /^[a-f0-9]{64}$/.test(digest) ? digest : null;
}
