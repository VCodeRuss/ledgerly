export const connectionErrorMessages = {
  invalid_url: "Enter a valid Firefly III base URL (http:// or https://), without /api/v1.",
  untrusted_url: "This URL is not configured for this deployment. Use the configured Firefly III address.",
  invalid_token: "Firefly III rejected the token. Check that it is a valid Personal Access Token.",
  unreachable: "Cannot reach Firefly III. Check that its server is running and reachable from Ledgerly.",
  wrong_server: "The server did not return the expected Firefly III API response. Check its base URL.",
  unsupported_version: "This frontend requires Firefly III v6.x with the v1 API.",
  server_error: "Unable to connect to Firefly III. Check that it is running, then try again.",
  configuration: "Check your Ledgerly environment settings, including the session secret, then restart Ledgerly.",
  expired: "Your session expired. Connect again.",
  csrf: "Request rejected. Open Ledgerly using its configured address and try again.",
} as const;

export const errorCopy = {
  network: "Unable to reach Firefly III. Check your connection and try again.",
  signIn: "Your sign-in is no longer valid. Reconnect to Firefly III in Settings.",
  permission: "Firefly III did not allow this action. Check your account permissions and connection settings.",
  validation: "Check the entered values and try again.",
  notFound: "This record is no longer available. Refresh the page before continuing.",
  conflict: "This record or its related information has changed. Refresh and review it before continuing.",
  uncertainWrite: "The change could not be confirmed. Refresh and check your existing records in Ledgerly or Firefly III before trying again. Do not submit a duplicate.",
  unknown: "Unable to complete this request. Try again or check your connection in Settings.",
} as const;
export type ErrorKind = keyof typeof errorCopy;

/** Presentation only. Never interpolate a remote message, response body, path or credential. */
export function userErrorMessage(error: unknown, operation: "read" | "write" = "read", knownKind?: ErrorKind): string {
  if (knownKind) return errorCopy[knownKind];
  const value = typeof error === "object" && error !== null ? error as { status?: unknown; code?: unknown; message?: unknown; name?: unknown } : {};
  const status = value.status;
  if (operation === "read" && typeof value.code === "string" && Object.hasOwn(connectionErrorMessages, value.code)) {
    return connectionErrorMessages[value.code as keyof typeof connectionErrorMessages];
  }
  const statusCopy = (kind: ErrorKind) => operation === "write" ? `${errorCopy[kind]} Check your existing records before retrying.` : errorCopy[kind];
  if (status === 401) return statusCopy("signIn");
  if (status === 403) return statusCopy("permission");
  if (status === 400 || status === 422) return statusCopy("validation");
  if (status === 404) return operation === "write" ? errorCopy.uncertainWrite : errorCopy.notFound;
  if (status === 409 || status === 412) return statusCopy("conflict");
  // Existing local pre-write conflict errors have fixed wording. Use exact matches,
  // never a remote message substring; unknown failures during writes remain uncertain.
  if (error instanceof Error && status === undefined && conflictMessages.has(error.message)) return errorCopy.conflict;
  if (error instanceof Error && status === undefined && Object.hasOwn(safeLocalCopy, error.message)) return safeLocalCopy[error.message];
  if (operation === "write" && error instanceof Error && status === undefined && /^Firefly III created goal #\d+ in /.test(error.message)) {
    return "The goal was saved in a different currency. Refresh your goals and check the existing goal before trying again. Do not create a duplicate.";
  }
  if (operation === "write") return errorCopy.uncertainWrite;
  if (error instanceof TypeError || value.name === "AbortError" || status === 502 || status === 503 || status === 504) return errorCopy.network;
  return errorCopy.unknown;
}
const conflictMessages = new Set([
  "A selected account changed. Reopen the clone before saving.",
  "A selected counterparty changed. Reopen the clone before saving.",
  "This transaction changed since you opened it. Close and reopen it before saving.",
  "This schedule changed while editing. Close and reopen the editor before saving.",
  "This subscription changed while editing. Close and reopen the editor before saving.",
  "The subscription status is unavailable. Refresh it before saving.",
  "This rule changed since you opened it. Close, refresh and try again.",
  "Matching transactions changed. Test again before running.",
  "This group changed since you opened it. Close and refresh.",
  "This goal changed while editing. Close and reopen the editor.",
  "This goal changed since confirmation opened. Close and reopen the confirmation.",
  "This currency changed. Refresh and reopen its editor.",
  "This record changed since you opened the confirmation. Cancel, refresh and review it again.",
]);

// Fixed, locally authored validation and safety messages. No server text is echoed.
const safeLocalCopy: Record<string, string> = {
  "Transaction split identities are missing or ambiguous. No changes were submitted.": "Transaction split identities are missing or ambiguous. No changes were submitted.",
  "The split group is missing its required title. No changes were submitted.": "The split group is missing its required title. No changes were submitted.",
  "The requested bulk change could not be confirmed. Inspect the transaction before retrying.": "The requested bulk change could not be confirmed. Inspect the transaction before retrying.",
  "Choose active expense counterparties and ordinary, unreconciled, same-currency expenses without foreign amounts.": "Choose active expense counterparties and ordinary, unreconciled, same-currency expenses without foreign amounts.",
  "Select at most 50 transaction groups and 250 entries for one bulk operation.": "Select at most 50 transaction groups and 250 entries for one bulk operation.",
  "Goal-linked transfers are read-only here. Review the allocation in Firefly III.": "Goal-linked transfers are read-only here. Review the allocation in Firefly III.",
  "Goal association could not be verified. Refresh before editing or deleting this transfer.": "Goal association could not be verified. Refresh before editing or deleting this transfer.",
  "Goal linking requires a single same-currency transfer between two-decimal asset accounts.": "Goal linking requires a single same-currency transfer between two-decimal asset accounts.",
  "Choose a valid savings goal.": "Choose a valid savings goal.",
  "Existing goal associations cannot be changed here.": "Existing goal associations cannot be changed here.",
  "Reconciled transaction groups are read-only here.": "Reconciled transaction groups are read-only here.",
  "Special accounting transactions are read-only here.": "Special accounting transactions are read-only here.",
  "Could not load the complete list. Refresh or narrow the selection before continuing.": "Could not load the complete list. Refresh or narrow the selection before continuing.",
  "The primary or last enabled currency cannot be disabled.": "The primary or last enabled currency cannot be disabled.",
  "Enable the currency first.": "Enable the currency first.",
  "Use a three-letter currency code (A–Z).": "Use a three-letter currency code (A–Z).",
  "Enter a valid currency name (1–255 characters).": "Enter a valid currency name (1–255 characters).",
  "Enter a valid currency symbol (1–32 characters).": "Enter a valid currency symbol (1–32 characters).",
  "Use a name and symbol without ampersands or quotation marks in this version.": "Use a name and symbol without ampersands or quotation marks.",
  "Currency code and precision cannot be changed here.": "Currency code and decimal places cannot be changed here.",
  "That currency code, name or symbol is already in use.": "That currency code, name or symbol is already in use.",
  "Choose a precision from 0 to 12 decimal places.": "Choose 0 to 12 decimal places.",
  "Type the exact currency code to confirm deletion.": "Type the exact currency code to confirm deletion.",
  "Firefly III refused to disable this currency. It may still be used by accounts, transactions, budgets or other records. Leave it enabled.": "This currency may still be in use. Leave it enabled.",
  "A savings goal uses this currency or its currency could not be verified. Deletion blocked.": "A goal may use this currency. Leave it enabled or review your goals before deleting it.",
  "This group is not empty. Delete its rules individually first.": "This group is not empty. Delete its rules individually first.",
  "Enable the rule group before running it.": "Enable the rule group before running it.",
  "An active rule with a complete nonempty preview is required.": "Enable the rule and preview matching transactions before running it.",
  "Choose a valid start and end date.": "Choose a valid start and end date.",
  "This rule uses an advanced operator. Edit its logic in Firefly III.": "This rule uses an advanced operator. Edit its logic in Firefly III.",
  "Enter a rule name of 1–100 characters.": "Enter a rule name of 1–100 characters.",
  "To clear an existing description, use Firefly III. Other edits can be saved without changing it.": "To clear an existing description, use Firefly III. Other edits can be saved without changing it.",
  "Keep at least one enabled condition and action.": "Keep at least one enabled condition and action.",
  "Enter a value for each condition and action that requires one.": "Enter a value for each condition and action that requires one.",
  "Choose an existing rule group.": "Choose an existing rule group.",
  "Description is too long.": "Description is too long.",
  "Enter a group name of 1–100 characters.": "Enter a group name of 1–100 characters.",
  "Delete the rules in this group individually before deleting the group.": "Delete the rules in this group individually before deleting the group.",
  "Choose valid dates.": "Choose valid dates.",
  "Choose a valid month.": "Choose a valid month.",
  "Enter a budget name (1–100 characters).": "Enter a budget name (1–100 characters).",
  "The end date must be after the start date.": "The end date must be after the start date.",
  "Choose a period within Firefly III’s supported date range.": "Choose a period within Firefly III’s supported date range.",
  "Enter an amount greater than zero.": "Enter an amount greater than zero.",
  "Choose an enabled currency.": "Choose an enabled currency.",
  "Notes are too long.": "Notes are too long.",
  "Enter a name.": "Enter a name.",
  "Use 255 characters or fewer.": "Use 255 characters or fewer.",
  "Enter a goal name (up to 255 characters).": "Enter a goal name (up to 255 characters).",
  "Choose an asset account with a known currency.": "Choose an asset account with a known currency.",
  "Choose a valid start date before January 17, 2038.": "Choose a valid start date before January 17, 2038.",
  "Target date must be after the start date.": "Target date must be after the start date.",
  "Choose a linked account.": "Choose a linked account.",
  "Cannot remove more than is allocated to this account.": "Cannot remove more than is allocated to this account.",
  "Cannot allocate more than the remaining target.": "Cannot allocate more than the remaining target.",
  "Target cannot be below the saved amount. Remove money first.": "Target cannot be below the saved amount. Remove money first.",
  "Target date must be after the goal's start date.": "Target date must be after the goal's start date.",
  "Enter a positive amount within the goal currency precision.": "Enter a positive amount within the allowed decimal places.",
  "Enter a positive target within the goal currency precision.": "Enter a positive target within the allowed decimal places.",
  "The selected account currency is not enabled in Firefly III.": "The selected account currency is not enabled in Firefly III.",
  "The current goal total is unavailable.": "The current goal total is unavailable.",
  "The current allocation is unavailable.": "The current allocation is unavailable.",
  "Only disabled, non-primary custom currency candidates can be deleted here.": "Only disabled, non-primary custom currencies can be deleted here.",
};
