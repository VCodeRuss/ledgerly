# P7 — Functional UI foundations

Revision 3.1 calls for reuse of the existing UI. No retheme, density selector, decorative effects, new runtime dependency or screen migration quota.

## Static audit of the existing baseline

| Concern | Existing implementation | Decision |
| --- | --- | --- |
| Design tokens and responsive styling | `app/globals.css`, `components/ui/button.tsx`, `input.tsx`, `select.tsx`, `card.tsx` | Retain. No CSS change. |
| Monetary display | `components/ui/money-text.tsx`, `lib/money/format.ts`, tabular numeric CSS | Reuse; native/converted/estimated provenance should be explicitly implemented when the relevant feature is verified. |
| Dialogs and focus | `components/ui/dialog.tsx`, `sheet.tsx`, transaction editor native modal | Retain; native dialog provides focus containment. Test keyboard behavior in the feature using it. |
| Destructive confirmations | Existing transaction editor inline confirmation, existing module-specific confirmations | Retain; new destructive operations require an exact preview and explicit confirmation. No automatic use of an unverified generic modal. |
| Loading and empty states | `components/ui/skeleton.tsx`, `empty-state.tsx`, workspace loading and transaction editor loading state | Retain. |
| Safe errors | `lib/ui/error-messages.ts`, `app/(workspace)/error.tsx` | Retain sanitized messages; do not display raw backend text. |
| Optional transaction fields | Existing native details/summary for tags and notes | Reuse through `FormDisclosure`; reveal sections containing validation errors, and focus the error summary. Controls remain mounted and input is retained. |
| Performance | Lazy transaction editor via `transaction-editor.tsx`; no dependency or CSS additions in P7 | Production benchmark remains pending; 90+ target retained. |

For M2.2 and subsequent tasks, place reference/date fields in native disclosure groups as appropriate, identify errors inside the relevant group, and preserve actual field values when collapsing. Do not hide required fields or rely on color alone. Maintain keyboard access and existing transaction edit restrictions. Keep future fields out of the form until their Firefly contracts are verified.

## Evidence and pending checks

Static audit does not establish WCAG compliance, real browser focus behavior, or Lighthouse results. Fixture scenarios check repeated upstream note-field rejection, keyboard disclosure, focused error summary, preservation of entered notes, no mutation on rejection, and successful retry at mobile and desktop widths. Full app Playwright and production build must be run by the owner. No live API contract is changed by this task. P3 live verification and P5 native UI comparison remain open; P6 corrected regression and real-backend tests must be confirmed at the milestone gate if not already run. No feature code beyond this focused UI safeguard is authorized by P7.
