# Ledgerly v1.1.0 browser proxy allowlist — B2 review

Reviewed against reconstructed M1.5 source and vendored Firefly III 6.7.8 schema. This is a release safety correction, not a new feature. The table is the exact browser-facing method/path policy; it is not the entire Firefly API. The proxy accepts the existing optional `v1` prefix, and forwards only to its configured `/api/v1/` upstream.

- `{id}` accepts ASCII decimal digits only (including both budget and limit IDs). Tag mutations use the numeric `Tag.id` from the classification UI, not arbitrary names. `{code}` accepts exactly three uppercase ASCII letters, as in the existing currency editor. `convert_to_primary` is literal, not a wildcard.
- Session connection validation uses direct server-side `GET /v1/about` and `GET /v1/about/user` in `lib/firefly/connection.ts`; neither needs browser proxy authorization. Demo reads share the policy and demo writes remain blocked.
- The generated schema and generated operation inventory are unchanged and no longer authorize browser proxy calls. No body-level authorization or transaction eligibility changes are claimed by this route-only correction. Authentication, origin checking, path normalization and upstream response handling remain intact.
- Route additions require review of the UI caller, schema, reason and the independent pinned snapshot in `tests/proxy-allowlist.test.ts`; do not automatically regenerate that snapshot from the schema.

| Method | Path | Caller (under `lib/firefly/`) | Reason |
|---|---|---|---|
| DELETE | `/v1/bills/{id}` | `everyday-delete-api.ts` | Confirmed subscription deletion. |
| DELETE | `/v1/budgets/{id}` | `everyday-delete-api.ts` | Confirmed budget deletion. |
| DELETE | `/v1/budgets/{id}/limits/{id}` | `everyday-delete-api.ts` | Confirmed limit deletion. |
| DELETE | `/v1/categories/{id}` | `classification-api.ts` | Confirmed category deletion. |
| DELETE | `/v1/currencies/{code}` | `currency-management-api.ts` | Confirmed eligible custom currency deletion. |
| DELETE | `/v1/piggy-banks/{id}` | `goals-api.ts` | Confirmed goal deletion. |
| DELETE | `/v1/recurrences/{id}` | `everyday-delete-api.ts` | Confirmed recurring definition deletion. |
| DELETE | `/v1/rule-groups/{id}` | `rules-api.ts` | Confirmed eligible rule group deletion. |
| DELETE | `/v1/rules/{id}` | `rules-api.ts` | Confirmed rule deletion. |
| DELETE | `/v1/tags/{id}` | `classification-api.ts` | Confirmed deletion of selected numeric tag ID. |
| DELETE | `/v1/transactions/{id}` | `transactions-api.ts` | Confirmed selected transaction group deletion. |
| GET | `/v1/accounts` | `accounts-api.ts`, `combined-net-worth-api.ts` | List and filter accounts; native dated balance fallback. |
| GET | `/v1/accounts/{id}` | `accounts-api.ts`, `reconciliation-api.ts` | Selected account detail, dated balance and mutation preflight. |
| GET | `/v1/accounts/{id}/transactions` | `accounts-api.ts`, `reconciliation-api.ts` | Selected account history and statement activity; only explicit `type=all` newly permitted for the existing GET. |
| GET | `/v1/autocomplete/transactions` | `transaction-editor-api.ts` | Transaction description suggestions. |
| GET | `/v1/bills` | `dashboard-api.ts`, `subscriptions-api.ts` | Subscription list and dashboard upcoming subscriptions. |
| GET | `/v1/bills/{id}` | `everyday-delete-api.ts`, `subscriptions-api.ts` | Selected subscription detail and deletion preflight. |
| GET | `/v1/bills/{id}/transactions` | `subscriptions-api.ts` | Read selected subscription linked payments. |
| GET | `/v1/budgets` | `budgets-api.ts` | List budgets for selected period. |
| GET | `/v1/budgets/{id}` | `everyday-delete-api.ts` | Selected budget deletion preflight. |
| GET | `/v1/budgets/{id}/limits` | `budgets-api.ts` | Read selected budget period limits. |
| GET | `/v1/budgets/{id}/limits/{id}` | `everyday-delete-api.ts` | Read selected limit for deletion preflight. |
| GET | `/v1/categories` | `classification-api.ts`, `transactions-api.ts` | Load categories for classification and transaction editor. |
| GET | `/v1/currencies` | `accounts-api.ts`, `currency-management-api.ts` | List currency definitions and state. |
| GET | `/v1/insight/expense/category` | `dashboard-api.ts` | Dashboard spending breakdown by category. |
| GET | `/v1/insight/expense/no-category` | `dashboard-api.ts` | Dashboard uncategorized spending. |
| GET | `/v1/insight/expense/total` | `reports-api.ts` | Native expense totals for income/expense report. |
| GET | `/v1/insight/income/total` | `reports-api.ts` | Native income totals for income/expense report. |
| GET | `/v1/piggy-banks` | `dashboard-api.ts`, `goals-api.ts` | Savings goal list and dashboard progress. |
| GET | `/v1/piggy-banks/{id}` | `goals-api.ts` | Selected savings goal details and mutation preflight. |
| GET | `/v1/preferences/convert_to_primary` | `combined-net-worth-api.ts` | Read only convert_to_primary for native worth display. |
| GET | `/v1/recurrences` | `recurrences-api.ts` | List recurring definitions. |
| GET | `/v1/recurrences/{id}` | `recurrences-api.ts` | Selected recurring definition and deletion preflight. |
| GET | `/v1/rule-groups` | `rules-api.ts` | List rule groups. |
| GET | `/v1/rule-groups/{id}` | `rules-api.ts` | Read selected rule group and mutation preflight. |
| GET | `/v1/rule-groups/{id}/rules` | `rules-api.ts` | Check group members before confirmed group deletion. |
| GET | `/v1/rules` | `rules-api.ts` | List rules. |
| GET | `/v1/rules/{id}` | `rules-api.ts` | Read selected rule for unchanged-state preflight. |
| GET | `/v1/rules/{id}/test` | `rules-api.ts` | Read-only preview of selected rule. |
| GET | `/v1/search/accounts` | `accounts-api.ts` | Search account names. |
| GET | `/v1/search/transactions` | `transactions-api.ts` | Search transactions with UI filters. |
| GET | `/v1/summary/basic` | `dashboard-api.ts` | Read Firefly native summary for dashboard/worth. |
| GET | `/v1/tags` | `classification-api.ts`, `transactions-api.ts` | List tags for classification and editor. |
| GET | `/v1/transactions` | `dashboard-api.ts`, `transactions-api.ts` | Transaction list and dashboard recent transactions. |
| GET | `/v1/transactions/{id}` | `transactions-api.ts`, `reconciliation-api.ts` | Read selected group for edit/deletion preflight or fragmented statement membership. |
| POST | `/v1/accounts` | `accounts-api.ts` | Create an account. |
| POST | `/v1/bills` | `subscriptions-api.ts` | Create a subscription. |
| POST | `/v1/budgets` | `budgets-api.ts` | Create budget. |
| POST | `/v1/budgets/{id}/limits` | `budgets-api.ts` | Create limit for selected budget. |
| POST | `/v1/categories` | `classification-api.ts` | Create category. |
| POST | `/v1/currencies` | `currency-management-api.ts` | Create custom currency definition. |
| POST | `/v1/currencies/{code}/disable` | `currency-management-api.ts` | Disable selected currency. |
| POST | `/v1/currencies/{code}/enable` | `currency-management-api.ts` | Enable selected currency. |
| POST | `/v1/currencies/{code}/primary` | `currency-management-api.ts` | Select enabled currency as primary. |
| POST | `/v1/piggy-banks` | `goals-api.ts` | Create a savings goal. |
| POST | `/v1/recurrences` | `recurrences-api.ts` | Create recurring definition. |
| POST | `/v1/rule-groups` | `rules-api.ts` | Create rule group. |
| POST | `/v1/rules` | `rules-api.ts` | Create rule. |
| POST | `/v1/rules/{id}/trigger` | `rules-api.ts` | Explicitly run the selected rule after preview and confirmation. |
| POST | `/v1/tags` | `classification-api.ts` | Create tag. |
| POST | `/v1/transactions` | `liability-api.ts`, `transaction-editor-api.ts` | Create ordinary transaction or guided liability movement. |
| PUT | `/v1/accounts/{id}` | `account-order-api.ts`, `accounts-api.ts` | Edit selected account, archive/restore or change native position. |
| PUT | `/v1/bills/{id}` | `subscriptions-api.ts` | Edit selected subscription. |
| PUT | `/v1/budgets/{id}` | `budgets-api.ts` | Edit selected budget. |
| PUT | `/v1/budgets/{id}/limits/{id}` | `budgets-api.ts` | Edit selected limit. |
| PUT | `/v1/categories/{id}` | `classification-api.ts` | Edit selected category. |
| PUT | `/v1/currencies/{code}` | `currency-management-api.ts` | Edit selected currency definition. |
| PUT | `/v1/piggy-banks/{id}` | `goals-api.ts` | Edit or adjust selected goal. |
| PUT | `/v1/recurrences/{id}` | `recurrences-api.ts` | Edit selected recurring definition. |
| PUT | `/v1/rule-groups/{id}` | `rules-api.ts` | Edit selected rule group. |
| PUT | `/v1/rules/{id}` | `rules-api.ts` | Edit selected rule. |
| PUT | `/v1/tags/{id}` | `classification-api.ts` | Edit selected numeric tag ID. |
| PUT | `/v1/transactions/{id}` | `transaction-editor-api.ts`, `transactions-api.ts` | Edit selected transaction group or metadata. |
| DELETE | `/v1/transaction-links/{id}` | `transaction-links-api.ts` | Explicit journal link workflow; no link note updates or link-type administration. |
| GET | `/v1/link-types` | `transaction-links-api.ts` | Explicit journal link workflow; no link note updates or link-type administration. |
| GET | `/v1/transaction-journals/{id}/links` | `transaction-links-api.ts` | Explicit journal link workflow; no link note updates or link-type administration. |
| GET | `/v1/transaction-links/{id}` | `transaction-links-api.ts` | Explicit journal link workflow; no link note updates or link-type administration. |
| POST | `/v1/transaction-links` | `transaction-links-api.ts` | Explicit journal link workflow; no link note updates or link-type administration. |
| GET | `/v1/piggy-banks/{id}/events` | `goal-transfer-api.ts` | Verify selected goal allocation event. |
| GET | `/v1/transactions/{id}/piggy-bank-events` | `goal-transfer-api.ts` | Verify transfer association and protect linked groups before mutations. |

## P6 input validation

P6 retained the existing route policy; M2.3 stage A adds the five explicitly listed transaction-link operations; stage B adds two read-only event operations. `lib/firefly/proxy-input.ts` now checks current client JSON shapes and query parameters before forwarding, including the bounded rule-trigger date range. See [PROXY-INPUT-VALIDATION.md](PROXY-INPUT-VALIDATION.md) for the current wire contract, limitations and test commands. This is input validation, not record-level authorization. Review both the input policy and method/path policy for future capabilities.

## Regression coverage

The existing `integration/proxy-surface-audit.mjs` checks the policy against the schema/caller inventory; the normal Vitest suite pins the reviewed route list. The existing fixture browser suite adds an authenticated, same-origin HTTP denial scenario, checks the Ledgerly rejection body, and verifies that no corresponding request reached the fixture upstream, including routes where the fixture itself would return 404. An allowed numeric-ID request serves as the positive control. Fixture request logging records only method and pathname, including failed authentication, not credentials or body data.

The full fixture and disposable-backend regressions belong to release step 4; this change does not require real Firefly credentials.

## Multiple-origin session boundary (PR.3, accepted offline)

No route or method permissions change. `LEDGERLY_ORIGIN` may list comma-separated origins; every entry must be valid before any configured host is accepted. The browser-facing Host selects exactly one origin; an ambiguous scheme for the same normalized authority is rejected. A mutation's Origin must equal that selected origin and the existing cross-site Fetch Metadata rejection remains. Neither forwarded headers nor the internal request URL selects the authorized origin. Session reads, connect and disconnect use the same origin selection. HTTPS retains the `__Host-` cookie prefix, Secure, HttpOnly, SameSite=Strict, Path=/ and no Domain; HTTP is limited to loopback and retains the prior cookie name. Cookies are host-scoped, not port-scoped. A trusted TLS-terminating proxy must preserve Host and Origin, remove client forwarding headers, and keep the application listener private. Session encryption and route allowlist are unchanged. Accepted offline Windows regression includes isolated HTTPS browser behavior (self-signed fixture only). No new Firefly III live calls, production TLS trust, or reverse-proxy deployment verification. Release candidate verification remains separate.
