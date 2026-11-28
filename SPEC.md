# Spec: Beautiful Frontend for Firefly III

**Ledgerly · Specification revision 1.3 · 28 November 2026**

**Release target: Ledgerly v1.0**  
Source: original *Spec: Beautiful Frontend for Firefly III*, 27 November 2026, revised to reflect the agreed scope freeze and development decisions. The specification revision number is not the application release number.

Build a modern web frontend that replaces Firefly III's interface for everyday financial management and uses an unmodified Firefly III server as its backend through the REST API. No new accounting engine, database schema or business logic is written. Working title: Ledgerly.

## Revision summary

- Revision 1.3: Owner-directed scope change to FR-14/T4A.3. Remove the combined converted net-worth total and exchange-rate lookup/coverage logic. Present all reported native currency net-worth totals together in one dashboard card; retain a selected-currency history and cash flow. No exchange-rate fetching, conversion or combined total in v1.0.

- Revision 1.2: Complete currency definitions within FR-13/T4A.1: custom currency creation, name/symbol editing, guarded deletion and symbol/precision display. No exchange-rate administration or migration is added.

- Retain the original architecture, stack, design system and Sections 0–12. Retain all original v1 requirements except the explicitly revised quick-add autocomplete behavior and the narrowed meaning of frontend replacement.
- Add currency management, reliable USD/PHP transfers, native net worth by currency, completion of everyday CRUD and explicit subscription payment linking. Preserve existing rule and savings-goal management updates.
- Replace automatic browser datalists in transaction entry with consistent, deliberate dropdown selection and plain-text entry. Trim insignificant trailing zeros in monetary edit fields without rounding meaningful digits.
- Defer exchange-rate administration, automatic budget configuration, reconciliation, receipt attachments and full transaction export to a later release. Bank import remains a non-goal; link to the separately deployed Data Importer. Database backup and restore remain backend operations, not frontend features.
- Insert Phase 4A before the remaining packaging and end-to-end tasks. Preserve the original performance and accessibility acceptance targets. A delivered patch is not evidence that its acceptance tests have passed.

## 0. Instructions for the AI developer (read first)

- Treat this document as the single source of truth. Build in the order of Section 10 (Tasks), one task at a time.
- Before each task, restate the goal and acceptance criteria in 2–3 lines. After each task, list changed files, provide full source with paths (and an incremental update archive where practical), and explain exactly how to run and verify it. Stop until the user says “next”. Resolve reported errors before moving on.
- Do not add features that are not in this spec. If something is ambiguous, pick the simplest option, state your assumption in one line, and continue. The v1.0 scope is frozen: new work must be required for financial correctness, security, or completion of an existing requirement; otherwise seek explicit approval for a spec revision.
- Firefly III is the source of truth for all data and calculations (balances, budget limits, recurrence, rules). The frontend displays and edits; it never reimplements accounting logic or exchange-rate calculation.
- Endpoint names in Section 5 are a map, not a contract. Before using any endpoint, verify its method, payload, response and actual behavior against the OpenAPI spec for the running instance (or published version-specific API docs). Investigate backend implementation discrepancies rather than guessing. Allowlist only necessary routes and methods.
- Never use floating-point math for money. The API returns amounts as decimal strings; use decimal.js for arithmetic. Never round away meaningful digits on an edit. Numeric chart coordinates are presentation-only, not accounting amounts.
- UI quality is the main goal. Follow Section 7 strictly; do not ship default-looking components.
- Distinguish delivered code, local checks, live backend tests and final release acceptance. Do not claim tests passed if they were not run. Preserve existing data, fixes and configuration when applying patches.

## 1. Overview

Firefly III has excellent functionality (double-entry accounts, budgets, rules, recurring transactions, reports) but a dated, dense interface. This project keeps its backend capabilities and replaces the everyday interface. It does not promise complete Firefly III feature parity at v1.0; advanced features remain accessible in the original interface.

### Goals

- A UI that feels like a premium consumer fintech app (think Linear, Monarch, Copilot Money), not an admin panel.
- Fast to use: adding a transaction takes under 5 seconds.
- Great on desktop and phone.
- Works with stock, self-hosted Firefly III (v6.x) with no changes to it.
- Reliable everyday management of PHP and USD (and other supported enabled currencies), including transfers and net worth reporting without silently mixing currencies.
- Everyday create/edit/delete or archive actions can be performed in Ledgerly where the backend safely supports them.

### Non-goals (v1.0)

- Changing Firefly III itself, its database or its logic.
- Bank import. Keep using Firefly III's separate Data Importer and link to it from the UI when configured; do not implement an importer or require deployment of one for Ledgerly.
- Frontend database backup or restore, including reconstructing data by replaying writes through the API. Document backend-native backup responsibility; link to Firefly III's export where useful. Do not create a restore UI or expose database credentials.
- Exchange-rate administration (manual rate editing, rate providers, scheduled rate fetching); automatic budget configuration or rollover management; account reconciliation; receipt/file attachments; full transaction export and advanced reporting. These are candidates for v1.1 or later, not release gates. Existing FR-11 report CSV export remains in scope.
- User or admin management, webhooks, OAuth client management, audit logs, multiple financial administrations, transaction relationships and object grouping.
- Native mobile apps (responsive web only; installable as a PWA is a bonus).

### Key scenarios

- **S1:** I add an expense in a few keystrokes and see my balance and budget update at once.
- **S2:** I open the dashboard and understand my month at a glance.
- **S3:** I check how much budget is left and whether I'm on pace.
- **S4:** I search, filter and browse transactions quickly.
- **S5:** I see upcoming subscriptions and savings goal progress.
- **S6:** I receive USD income, transfer funds to a PHP account, and see the exact debited and credited amounts without changing either account's currency.
- **S7:** I see all reported native-currency net-worth totals together without currency conversion or a combined total.
- **S8:** I can maintain my everyday records and link an actual payment to an existing subscription without leaving Ledgerly.

## 2. Architecture

- Backend: the official Firefly III Docker image, untouched, with its own database. It owns all data.
- Frontend: a Next.js app (this project). The browser talks only to the Next.js server, which proxies requests to Firefly III. This avoids CORS problems and keeps the Firefly III access token out of browser JavaScript.
- Request flow: Browser → Next.js route handlers (`/api/ff/*`, thin proxy with auth) → Firefly III (`/api/v1/*`).
- The frontend stores no financial data of its own. Only UI preferences (theme, layout, saved filters) live in the browser.
- Currency settings, conversion data, schedules, subscription links and all financial records are stored and governed by Firefly III. No independent FX service, rate database, ledger, backup engine, import engine or recurrence scheduler is introduced.

## 3. Tech stack

- Framework: Next.js (App Router), TypeScript strict mode.
- Styling: Tailwind CSS + shadcn/ui, heavily customized to Section 7.
- Charts: Recharts, customized; lightweight SVG is acceptable for the dashboard sparkline (existing implementation decision).
- Data and forms: TanStack Query; React Hook Form + Zod.
- API client: openapi-typescript + openapi-fetch, generated from Firefly III's OpenAPI file.
- Money math: decimal.js.
- Animation: Framer Motion (subtle only); lightweight equivalent motion is acceptable where it preserves the requirements.
- Mocking: MSW (Mock Service Worker) for demo mode and tests.
- Testing: Vitest (unit), Playwright (end-to-end flows).
- Packaging: Docker + docker-compose.

If the AI developer strongly prefers a different stack, it must justify the change in one paragraph before starting.

## 4. Connecting to Firefly III

- **Connect screen.** On first run, ask for the Firefly III base URL and a Personal Access Token (created in Firefly III under Options, Profile, OAuth). Validate with GET `/api/v1/about` and GET `/api/v1/about/user`. Show clear errors for wrong URL, bad token, unreachable server and unsupported version.
- **Env alternative.** `FIREFLY_URL` and `FIREFLY_TOKEN` environment variables skip the Connect screen for single-user home setups.
- **Token safety.** The token lives only on the server: an encrypted, httpOnly, sameSite cookie session, or env. Never in client JavaScript or localStorage.
- **Proxy.** Every proxied call sends `Authorization: Bearer <token>` and `Accept: application/json`. Add short server-side caching and request de-duplication where safe. Keep caches scoped to the authenticated connection; never cache mutations. Preserve required JSON Content-Type handling on bodyless mutation routes where the backend requires it.
- **Pagination.** List endpoints are paginated (page, limit). The UI pages through them with infinite scroll or appropriate paginated controls; do not silently truncate a report or claim a complete deletion/preview check using only the first page.
- **Response shape.** Firefly III responses are JSON:API-like (`data[].id`, `data[].attributes`, `meta.pagination`). A mapper layer in `lib/firefly/mappers` converts them into clean domain types so components never touch raw responses.
- **Naming.** Firefly III's bills appear as Subscriptions in the UI, whatever the endpoint is called.
- **Errors.** Show Firefly III's field-level validation errors inline on write operations (POST, PUT, DELETE). Confirm destructive actions and do not report success until the backend confirms the operation.

## 5. API map (verify every endpoint against the OpenAPI spec)

All paths below are relative to `/api/v1`. This is a working map, not a validated exhaustive endpoint allowlist. Verify new operations, especially cross-currency fields, converted values, and subscription linking, before implementation.

| Area | Endpoints (v1) | Used for |
|---|---|---|
| Connection | `/about`, `/about/user` | Validate connection, show version |
| Accounts | `/accounts`, `/accounts/{id}`, `/accounts/{id}/transactions` | List, detail, create, edit, archive |
| Transactions | `/transactions`, `/transactions/{id}`, `/search/transactions` | CRUD, splits, search, filters, cross-currency amounts and subscription links |
| Categories | `/categories`, `/categories/{id}`, `/categories/{id}/transactions` | CRUD, per-category views |
| Tags | `/tags`, `/tags/{tag}` | CRUD, filtering |
| Budgets | `/budgets`, `/budgets/{id}`, `/budgets/{id}/limits`, `/budgets/{id}/limits/{limitId}`, `/available-budgets` | Limits, spent, remaining; supported CRUD |
| Subscriptions | `/bills`, `/bills/{id}`, `/bills/{id}/transactions` | Upcoming and linked transactions, CRUD |
| Recurring | `/recurrences`, `/recurrences/{id}` | List, create, edit, delete; server schedules |
| Savings goals | `/piggy-banks`, `/piggy-banks/{id}` | Progress, allocations, CRUD |
| Rules | `/rules`, `/rules/{id}`, `/rule-groups`, `/rule-groups/{id}`, `/rules/{id}/test`, `/rules/{id}/trigger` | CRUD, enable/disable, preview, run |
| Summary and charts | `/summary/basic`, `/chart/account/overview`, `/insight/*` | Dashboard and reports, native currency totals only |
| Select options | `/accounts`, `/categories`, `/tags`, `/budgets`, `/bills`; `/autocomplete/accounts`, `/autocomplete/categories`, `/autocomplete/tags` if needed | Populate deliberate selection controls, not automatic browser popups |
| Currencies | `/currencies`, `/currencies/{code}`, `/currencies/{code}/enable`, `/currencies/{code}/disable`, `/currencies/{code}/primary` | Currency definitions (GET/POST/PUT/DELETE as applicable), precision, enable/disable, primary currency |
| Export | `/data/export/transactions` (reference only; deferred) | Backend transaction export; FR-11 report CSV is generated from report results |

No exchange-rate endpoints, database restore endpoints or importer endpoints are required by v1.0. A narrow read of `/preferences/convert_to_primary` may be used to prevent mislabeling converted summaries; no conversion preferences are changed by Ledgerly.

## 6. Functional requirements

### FR-1 Connect and session

Connect screen, connection check, disconnect, and a settings page to change URL or token.

### FR-2 Dashboard

Net worth, this period's income, spending and savings, spending by category, budget progress, upcoming subscriptions, recent transactions, and savings goals. All financial figures come from Firefly III summary and insight endpoints or the corresponding server-reported resources. Net worth by currency follows FR-14; show all reported native currency totals together.

### FR-3 Accounts

List grouped by type (asset, expense, revenue, liability), account detail with balance over time and transactions, create, edit and archive. Show native account currency and monetary amounts accurately. Do not reinterpret existing records when primary currency changes. Archive is the normal removal operation for accounts with financial history; do not introduce destructive account deletion as an everyday release requirement.

### FR-4 Transactions

- Create, edit and delete withdrawals, deposits and transfers, including split transactions.
- List grouped by day with daily totals, plus search and filters (date range, account, category, tag, type, amount). Never add unrelated currency amounts together.
- Bulk select to categorize, tag or delete.
- Quick-add sheet from anywhere (button and keyboard shortcut). Description and notes are plain text. Payee, payer, category, tags, accounts and budget use consistent, themed selection controls with explicit “New…” options where supported. No browser datalist suggestion popups or automatic description suggestions. Disable browser autocomplete where practical; retain keyboard accessibility and explicit creation of new values.
- Clean edit amounts using currency-specific precision and remove only insignificant trailing zeros. Do not change stored values merely by opening the editor.
- Support cross-currency transfers as specified in FR-13 and subscription payment links as specified in FR-16.

### FR-5 Categories and tags

CRUD, with color and icon chips kept as UI preferences if Firefly III does not store them.

### FR-6 Budgets

Budgets with limits per period, spent and remaining, and a daily pace indicator (on track, over pace, over budget). Create and edit budgets and limits; complete supported deletion operations with confirmation and refresh related data. Use backend-reported spending for the actual limit period. Automatic budget setup, rollover and overspend correction configuration remain in Firefly III for v1.0.

### FR-7 Subscriptions

Upcoming and overdue view, amount ranges, linked transactions, create and edit. Complete deletion and safe active/inactive management under FR-15. Payment linking is FR-16. Use Firefly III's expected dates and payment records; do not implement a matching or scheduling engine. Clearly label bounded lookback/forecast windows.

### FR-8 Recurring transactions

List, create, edit, pause and delete recurrences with a readable schedule summary. The server creates transactions; the frontend never does. Display server-provided future occurrences. Preserve existing advanced templates and repetition IDs when editing; unsupported advanced or cross-currency recurrence editing can remain in Firefly III. Document native cron setup for automatic execution.

### FR-9 Savings goals

Progress, target date, add and remove money, projected completion, create, edit name/target/date and delete with confirmation. Firefly III owns allocations. Adding/removing money is a reservation within a linked account, not a bank transfer. Preserve linked account IDs and currency; reject a target below the amount already allocated unless the user first removes money. Clearly label projections as estimates. Advanced account relinking and currency changes remain in Firefly III.

### FR-10 Rules

View rule groups and rules in a readable sentence style, create, edit, enable or disable, delete, test against existing transactions, and run on demand. Create/edit groups, change active status and delete empty groups only. New rules default to disabled/manual activation. Preserve unsupported advanced operators; advanced ordering and movement between groups remain in Firefly III. Require a bounded date range, complete preview and explicit confirmation before execution; recheck relevant rule and match state immediately before submission. Testing is read-only. Do not claim a count of changed transactions unless Firefly III returns it.

### FR-11 Reports

Spending by category, income vs. expense, net worth over time, and budget performance, each with a date-range picker and CSV export. Preserve currency separation, exact-value tooltips and detailed report rows. Use clearly labeled full budget limit periods when the backend reports full-period spending. Full transaction export is a separate feature, deferred.

### FR-12 Settings

Theme (light, dark, system), date and number format, first day of week, default dashboard range, and keyboard shortcut preference. Keep these UI preferences local. Connection management and links to Firefly III and the separately configured Data Importer belong here. Currency management is server-backed under FR-13. Native date inputs may follow OS conventions; custom calendars honor the week-start preference.

### FR-13 Currency management and cross-currency transfers (new)

- List available currencies, enabled state, symbols and decimal places. Enable/disable existing supported currencies and set the primary currency through verified Firefly III operations. Block disabling the primary currency; respect backend refusals to disable in-use currencies. Do not automatically disable EUR or migrate existing accounts. Read back settings and invalidate affected data after writes.
- PHP and USD must work simultaneously. Primary currency selection does not convert existing account balances, alter historical amounts or change an account's native currency.
- For a cross-currency transfer, display the source and destination currencies and provide separate exact sent/received amount fields. Example: send USD 500.00, receive PHP 29,000.00 (illustrative amounts, not a quoted rate). Preserve both decimal values through create, edit and reload. Use Firefly III's verified transaction fields and validation, not a local conversion engine.
- Show both currency amounts on cross-currency transfer details and use appropriate native amounts in account views. A transfer must not be counted as income or spending by the frontend. Same-currency transfers, income, expenses, splits and previous editor behavior must not regress. Unsupported complex combinations must be explicitly blocked or directed to Firefly III rather than silently dropping amounts.
- Create custom currency definitions with a unique three-uppercase-letter code, name, symbol and initial precision 0–12 (actual v6.7.8 request validation; the OpenAPI description is broader). Enable the new currency without switching primary. Edit existing names and symbols only; keep codes and existing precision immutable. Use backend-provided symbols and precision where available, preserve exact amounts, and test high-precision inputs and display.
- Definition creation, editing and deletion require Firefly III owner rights; verify read-back, including unchanged primary/enabled state on metadata edits. Offer deletion only for disabled non-primary custom candidates, protect recognized standard currencies, require exact code confirmation, respect server usage/fallback validation, and check visible savings-goal references. The API has no authoritative custom flag and definitions are global; do not claim exhaustive usage checks across administrations. Disable instead when uncertain. No force cleanup. Changing existing currency precision, exchange-rate management and historical account currency migration remain out of scope.

### FR-14 Net worth by currency (revised)

- Display all server-reported native-currency net-worth totals in one dashboard card, with primary currency first when available. Show each currency code, symbol, exact value and common as-of date. Do not display a combined converted total, fetch exchange rates or assume any conversion. Retain historical currencies when reported; do not manufacture zero values for unreported currencies.
- Use Firefly III's native summary totals, including its own account eligibility and net-worth adjustments. The global dashboard currency selector controls the history chart, income, spending and saved amount, not the visibility of the other net-worth totals. Preserve missing history points as gaps.
- If the server's conversion preference is enabled or cannot be verified, withhold native-labeled summary figures rather than display converted values as native. A clearly labeled, same-currency breakdown of dated active asset/liability account balances may be shown in the same card, explicitly distinct from net worth and its exclusions/virtual-balance adjustments. No separate converted-total panel or rate-availability warning is needed when native summaries are available. Do not change the server's conversion preference automatically.
- Compare native net worth and selected currency history against Firefly III; test PHP, USD and any reported historical/custom currencies. No currency mixing in any financial totals.

### FR-15 Everyday CRUD completion (new)

Audit the delivered screens before adding operations. Complete missing safe everyday operations within existing resource types: budgets and limits, subscriptions, recurrences, categories/tags, goals, and rules/groups. Preserve account archive behavior rather than requiring permanent deletion of financial accounts. Do not rebuild actions that already work. Use a confirmation that names the record and explains backend side effects, prevent duplicate submission, recheck dependent state where necessary, and refresh affected queries after success. No generic destructive admin actions or cascade deletion of nonempty rule groups. Where an operation is unsupported or unsafe through the verified API, explain the limitation and provide a Firefly III fallback; do not fake CRUD or bypass backend checks.

### FR-16 Subscription payment linking (new)

- In the expense editor, let a user explicitly select an existing subscription or choose no subscription. Use the server-supported association (verify the exact transaction field and unlink semantics) and keep existing links on unrelated edits.
- Support linking, changing and unlinking an existing payment when the verified API permits it. Save and read back the transaction, then refresh linked transactions, subscriptions, recent activity and Dashboard.
- Do not create a second transaction when linking a payment, auto-match based on descriptions, or mark a bill paid locally. The backend alone determines paid/upcoming/overdue status. Show a clear error if the selected transaction or subscription is invalid or unsupported.

## 7. UI and design system (the most important section)

Principles: calm, spacious, fast, confident. Numbers are the hero. Never show raw tables when a well-designed list works better.

### Visual language

- Typography: Inter (or Geist). Tabular numerals (`font-variant-numeric: tabular-nums`) for all money. Scale: 12 / 14 / 16 / 20 / 28 / 40. Large, light-weight figures for headline balances.
- Color: neutral base with ONE brand accent (default: refined indigo or emerald). Semantic colors used sparingly: positive (soft green), negative (soft red), warning (amber). Expenses render in neutral text by default so the screen is not a wall of red.
- All colors are design tokens (CSS variables) with fully designed light and dark themes; dark mode is designed, not inverted.
- Shape and depth: 12–16px radius on cards, 8px on inputs, 1px low-contrast borders, very soft shadows.
- Spacing: 4px grid; 24px card padding on desktop. Compact outer spacing, thin theme-aware scrollbars and no unnecessary empty grid space.
- Icons: one set (Lucide). Categories and accounts get colored icon chips.
- Motion: 150–250ms ease-out; number count-up on dashboard load; smooth list changes; respect `prefers-reduced-motion`.

### Layout

- Desktop: slim collapsible sidebar (Dashboard, Transactions, Accounts, Budgets, Subscriptions, Goals, Reports, Rules, Settings); top bar with global search, date range and a prominent Add transaction button. Recurring transactions is a secondary link under Subscriptions; Categories & tags is accessible through Transactions/Settings.
- Mobile: bottom tab bar with a center floating add button; sheets instead of modals.
- Command palette (Cmd/Ctrl+K): navigate, search transactions, create things.
- Shortcuts: N new transaction, / search, G then D, T, A or B to navigate. Respect editable fields and user shortcut opt-out.

### Key screens

1. **Dashboard:** net worth hero number with sparkline; income, spending and saved this period; spending by category; budget progress rings; upcoming subscriptions; recent transactions; goal progress. All native net-worth totals are shown together; currency selection controls history and cash flow as defined in FR-14.
2. **Transactions:** grouped by day with daily totals; each row has a category icon chip, description, account, tags and a right-aligned amount; sticky filter bar with removable chips; inline category editing. Cross-currency details show both native amounts.
3. **Quick-add sheet:** amount first (large), then plain-text description, category, account, date (default today). Themed dropdowns for payer/payee, categories, tags, accounts and budgets; no automatic suggestion popups. Show optional subscription linking for expenses and separate received amount for cross-currency transfers. Enter saves, Shift+Enter saves and adds another; respect dropdown keyboard interactions.
4. **Budgets:** a card per budget with progress bar, spent and left, and a daily pace marker.
5. **Reports:** interactive charts with tooltips, consistent colors and range presets (This month, Last 30 days, This year, Custom).
6. **Rules:** sentence-style rendering (When description contains Spotify, then set category to Subscriptions).
7. **Settings:** simple regional and appearance preferences, currency management and connection controls. Clearly distinguish server-backed settings from browser preferences.

### States and polish (required)

- Skeleton loaders for every async view; designed empty states with a clear call to action; friendly inline validation errors; toast confirmations with Undo for deletes where the API allows reversal.
- Optimistic updates on transaction create, edit and delete, rolled back with a clear message if Firefly III rejects them. For sensitive multi-step or destructive operations, use confirmed server results before success messaging.
- Accessibility: WCAG AA contrast, full keyboard navigation, visible focus rings, proper labels.
- Performance: Lighthouse performance 90+ on the dashboard; virtualize lists past 200 rows. The final audit also requires Lighthouse accessibility 90+ (Section 10).

## 8. Frontend architecture

- Folders: `app/` (routes), `components/ui/` (design system primitives), `components/features/`, `lib/firefly/` (generated client, proxy helpers, mappers), `lib/money/` (decimal helpers and formatting), `mocks/` (MSW handlers and fixtures), `tests/`.
- Generated client: run openapi-typescript against the OpenAPI file of the target Firefly III version. Regenerate with one npm script.
- Mappers: raw API types are converted to domain types (Account, Transaction, Budget, and so on) in one place and unit-tested with fixtures. Native currency, foreign currency and primary-currency conversion fields remain distinct; missing conversion fields stay missing.
- Money: amounts are decimal strings end to end. Format with Intl.NumberFormat using each currency's decimal places without losing decimal precision. Never convert to float for monetary display or sums; nonfinancial chart geometry may use numeric coordinates after exact-value computation.
- Caching: TanStack Query with sensible stale times; after any write, invalidate related queries (account balances, budgets, dashboard summary, currencies, subscription links, as appropriate).
- Server routes: `/api/ff/*` proxy checks the session, attaches the token, forwards the request, and returns Firefly III's status and body unchanged on errors.
- Demo mode: a `DEMO=1` flag serves realistic MSW fixtures (6 accounts, 3 months of transactions, budgets, subscriptions, a goal) so the UI can be judged with no Firefly III server. Extend fixtures for mixed currencies, missing native values and subscription links. Demo mutation support must be isolated from real financial data; if demo remains read-only, write-path E2E coverage needs an isolated test backend or stateful test mocks.

## 9. Non-functional requirements

- **Security:** token never reaches browser JavaScript; httpOnly sameSite cookies; CSRF protection on proxy write routes; strict CSP; no secrets in the repo (`.env.example` provided). Document that the app should be served over HTTPS. Do not expose backend/database ports publicly or create a general-purpose forwarding proxy.
- **Compatibility:** target Firefly III v6.x and its v1 API; current development baseline is the official `fireflyiii/core:version-6.7.8` image. Show a clear warning if the connected version is outside the tested range. Do not claim compatibility with all v6.x versions without tests.
- **Dev environment:** `docker-compose.dev.yml` runs the official Firefly III image with its database plus the Next.js app. A seed script uses the Firefly III API to create the demo data. Follow Firefly III's own Docker documentation for required environment variables. The current Windows development setup uses Ledgerly at `http://127.0.0.1:3001` and Firefly III at `http://localhost:8080`; retain existing local volumes and launcher. Production deployment is configurable and must not replace or reseed an existing database.
- **Browsers:** latest Chrome, Safari, Firefox, and mobile Safari and Chrome. Desktop-first development does not waive responsive release acceptance.
- **Operations:** document Firefly III's native scheduled cron for recurring transactions and its database backup responsibility. Provide no frontend restore implementation. Do not include actual tokens, credentials or personal financial data in public demo fixtures, screenshots or Git history.

## 10. Task breakdown (build in this order)

Retain original task IDs so previous updates remain traceable. The extra Phase 4A is the only essential feature-completion phase before final release. Status notes below reflect delivery history, not a full acceptance audit of the local installation.

### Phase 0: Foundation

- **T0.1 Scaffold.** Next.js, TypeScript, Tailwind, shadcn/ui, Vitest, MSW. Done when: `npm run dev`, `npm test` and `npm run lint` pass on a blank app.
- **T0.2 Dev environment and demo mode.** Compose file for Firefly III, seed script, MSW fixtures. Done when: `DEMO=1 npm run dev` serves fixtures and the compose file brings up a real Firefly III with demo data.
- **T0.3 API layer.** Generated client, `/api/ff/*` proxy, Connect screen, session cookie. Done when: a valid token connects, and bad URL, bad token and unreachable server each show a distinct error.
- **T0.4 Design system.** Tokens for light and dark, and primitives (Button, Input, Select, Card, Badge, Sheet, Dialog, Toast, Skeleton, EmptyState, MoneyText, IconChip). Done when: a `/design` page shows every primitive in both themes.
- **T0.5 App shell.** Sidebar, top bar, mobile tab bar, theme toggle, command palette skeleton. Done when: navigation works at mobile and desktop widths.

### Phase 1: Money in and out

- **T1.1 Mappers and money utilities** with unit tests on fixtures. Done when: no floating-point monetary arithmetic exists (checked by a test or lint rule).
- **T1.2 Accounts.** List by type, detail with balance chart, create, edit, archive. Done when: balances shown match Firefly III's own for the seeded data.
- **T1.3 Transactions list.** Grouping, filters, search, infinite scroll, bulk actions. Done when: 1,000 transactions scroll smoothly.
- **T1.4 Add, edit, delete.** Quick-add sheet with themed dropdowns and plain-text fields (revised from autocomplete), splits, optimistic updates and keyboard shortcuts. Done when: a transaction can be added in under 5 seconds with the keyboard only, and Firefly III validation errors show inline.

### Phase 2: Organization and insight

- **T2.1** Categories and tags.
- **T2.2** Budgets with limits, spent, remaining and pace indicator.
- **T2.3** Dashboard per Section 7. Done when: every widget shows real data with skeleton loading.
- **T2.4** Reports with date-range presets and CSV export.

### Phase 3: Planning and automation

- **T3.1** Subscriptions with upcoming and overdue view.
- **T3.2** Recurring transactions list, create and edit.
- **T3.3** Savings goals with progress and projection, create/edit/delete and allocation management (including currency fix).
- **T3.4** Rules viewer and editor with test and run; rule and group creation, editing and safe deletion (including proxy fixes).

### Phase 4: Settings and UI polish (original tasks delivered)

- **T4.1 Settings (FR-12).** Delivered; acceptance requires persisted preferences and secure connection controls.
- **T4.2 Polish pass.** Empty and error states, accessibility audit, reduced motion, performance audit. Includes the approved transaction-dropdown and amount-display fixes. Done when: Lighthouse performance and accessibility are both 90+ on the dashboard; desktop and mobile visual checks pass. Final acceptance remains open until measured on the running application.

### Phase 4A: Essential feature completion (new; scope frozen)

- **T4A.1 Currency management (FR-13).** Update delivered; confirm local verification before continuing. Done when: enable PHP, keep USD enabled, set primary currency, reload and confirm settings persist; primary currency cannot be disabled; existing balances and historical records are unchanged. Currency picker options refresh correctly. Complete the approved custom-currency extension: create and reload a disposable definition, edit name/symbol without changing code/precision or primary state, test disabled-unused deletion with typed confirmation, and verify currency-specific precision and existing USD/PHP functionality in an isolated test instance.
- **T4A.2 Cross-currency transfers (FR-13).** Done when: create and edit a USD → PHP transfer with independently specified decimal sent/received amounts; both amounts survive reload and match Firefly III account changes. Repeat in reverse direction; test same-currency transfers, validation, cancel, deletion and no regression in expenses/income/splits. Unsupported combinations produce explicit errors. No FX administration.
- **T4A.3 Net worth by currency (FR-14; revised).** Done when: one dashboard card shows every reported native net-worth total with correct currency and as-of date; the selected currency changes history and cash flow but not the currency totals. Verify PHP/USD and historical currencies against Firefly III. No combined converted figure or exchange-rate requests; if native summary semantics cannot be verified, show clearly labeled native account balance fallback without claiming it is net worth. Local verification remains required.
- **T4A.4 Missing CRUD operations (FR-15).** Done when: the operation audit identifies existing working actions and fills supported gaps for budgets/limits, subscriptions and recurring transactions, and verifies existing categories/tags, goal and rule/group management. Test confirmation, cancel, backend rejection, refresh, and dependent data preservation. Account archive remains the default. Document any justified backend limitation.
- **T4A.5 Subscription payment linking (FR-16).** Done when: create an expense linked to an existing subscription, edit/reassign/unlink when supported, reload, compare linked history and payment status with Firefly III, and verify no duplicate transactions or balance changes solely from linking. Verify unrelated edits preserve associations.

### Phase 4B: Final release (resume original finish tasks)

- **T4B.1 Final UI consistency pass.** Review new Phase 4A fields and states in light/dark, desktop/mobile; ensure dropdowns remain clean, keyboard navigation works, precision is preserved and no horizontal overflow occurs. Run the final dashboard Lighthouse audit against production mode; meet T4.2 targets. No additional feature expansion.
- **T4.3 Packaging (original ID retained).** Dockerfile, production compose file that runs Ledgerly next to an existing Firefly III, README, `.env.example`. Done when: production startup, authentication, restart and existing-data preservation are verified; documented native Firefly III cron supports scheduled recurrence without Ledgerly being open; backup guidance points to backend-native procedures. Include a configurable Data Importer link, not an importer implementation.
- **T4.4 End-to-end tests (original ID retained).** Playwright: connect, add a transaction, view a budget, filter transactions; extend for USD/PHP transfer, primary-currency management, native net worth and fallback, CRUD and subscription linking. Use demo mode for read-only flows; exercise mutations in stateful isolated test fixtures or a disposable Firefly III test instance, never the user's real records. Include API failures, rollback, restart, light/dark and responsive verification. Run full typecheck, lint, tests and production build.
- **T4B.2 Release documentation and publication gate.** Prepare GitHub README, screenshots using demo data, installation/upgrade guidance, supported versions, known limitations, licensing and third-party notices. Review Firefly III and all redistributed components' licenses before publication. Scan source/history for secrets and personal data. Public release only after Section 11 is satisfied and the owner approves publication; do not publish automatically.

### Post-v1.0: Deferred features (not release blockers)

- Candidate v1.1+: exchange-rate management, automatic budgets, reconciliation, receipt attachments, full transaction export, advanced reports and advanced resource management. Prioritize individually in a new spec revision; none is promised for a particular release date.
- Bank import continues to use the separate Firefly III Data Importer; backup and restore stay backend responsibilities. They are not planned Ledgerly frontend features.
- Original optional Phase 5 (AI features): natural-language entry (“coffee 4.50 yesterday” fills the form) and a plain-English monthly summary. Opt-in, with a user-supplied API key; require separate approval and specification after v1.0.

## 11. Definition of done (v1.0)

- All in-scope Section 6 requirements (FR-1 through FR-16) implemented and all pre-release Section 10 tasks complete. Explicitly deferred or backend-only features are not blockers. Any further scope change must be documented and approved.
- Unit tests pass for mappers and money utilities; end-to-end flows pass. Typecheck, lint and production build pass on the integrated codebase. Record actual results rather than predicted test totals.
- USD/PHP acceptance: currency settings persist, native balances match Firefly III, both transfer amounts survive round-trips, all reported native net-worth totals match the backend without conversion; unavailable native summaries are not mislabeled, subscription linking causes no duplicate payments, and historical currencies remain intact.
- UI matches Section 7 in light and dark themes on desktop and mobile. Measured Lighthouse performance and accessibility are both at least 90 on the production Dashboard. Keyboard and responsive behavior are verified; list performance target is checked.
- The app runs against a stock Firefly III and in demo mode; Firefly III needs no modification. Existing database volumes, token security and financial history survive upgrade and restart. Native recurrence scheduling is documented and tested in an isolated environment.
- README, environment example, supported-version policy, known limitations, licensing review and secret scan are complete. Public release is subject to owner approval.

## 12. Assumptions and open questions

- Assumed “beautiful ai” in the original request means beautiful UI.
- Single user, one Firefly III instance per deployment.
- Target is Firefly III v6.x with the v1 API; the experimental v2 endpoints are not used. Version 6.7.8 is the current development baseline.
- Features Firefly III does not expose through its API (for example, some admin pages), or that are explicitly deferred, stay in the original interface; link to it from Settings.
- Account and category colors and icons are UI-only preferences unless the API stores them.
- PHP is the suggested primary currency for the user's PHP/USD workflow, not an imposed default for all installations. Keep EUR or other historical currencies enabled where needed. No automatic migration or balance conversion is authorized.
- The exact Firefly III cross-currency transfer fields, native summary semantics and the conversion-preference guard, and subscription unlink behavior must be confirmed against the version-specific API and tested before the corresponding tasks can be accepted.
- Implementation delivery through T4.2 and T4A.1 does not establish complete acceptance. Remaining audits, local verification, production packaging and E2E tests are outstanding unless actual results are recorded. Previous additional roadmap items not listed in Phase 4A are superseded by this scope freeze.
