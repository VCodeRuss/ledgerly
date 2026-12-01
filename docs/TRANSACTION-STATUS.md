# M2.4 — Transaction status and protected accounting entries

## Evidence and policy

The vendored Firefly III 6.7.8 schema `TransactionTypeProperty` lists withdrawal, deposit, transfer, reconciliation and `opening balance`. `TransactionSplit.reconciled` is optional and documented as preventing amount edits when true. The schema does not establish that all metadata edits or deletion are forbidden by Firefly. Ledgerly deliberately treats the entire reconciled or special group as read-only in its transaction editor and explicit transaction bulk/category/tag/delete paths. This is a conservative frontend policy pending M3, not a new backend security boundary. Other Firefly clients and rule execution remain subject to Firefly's own rules.

Special types not in the enum (including liability credit/debit labels from the roadmap) are handled defensively, without claiming the backend emits them. Unknown types are read-only. No additional special-type create/update fields or API routes are enabled. Existing liability movements (ordinary deposit/withdrawal) remain excluded from the generic financial editor because their account roles and backend edit semantics need separate verification. Existing ordinary liability metadata/category/tag/delete behavior is unchanged unless a group is reconciled or special. The user can review restrictions in Firefly III; connection links are available in Settings where configured.

A missing reconciliation flag is not asserted to mean reconciled or unreconciled; the API field is optional and the prior editing behavior is retained for that case. A true flag is visibly marked. A group with any reconciled or special sibling cannot be selected or modified through these transaction workflows. Pending optimistic IDs and missing/duplicate journal IDs cannot be selected. The write helpers re-read the record before modifying it; the editor already checks for stale snapshots. This check is not atomic with the write. A race or direct API access still depends on Firefly. No flag toggling or reconciliation workflow is introduced before M3.

Transaction list and recent activity show readable labels; special raw amounts retain their sign in the main list, and account activity retains its existing direction/currency semantics. Daily totals and financial calculations are unchanged. Account history and dashboard also display reconciled status and special type labels. The synthetic browser fixture tests labels, excluded selection and an external flag change after selection; it is not evidence of live mutation semantics.

## Evidence pending

- Local full Vitest, build and Playwright on owner machine.
- Live read-back of special type/flag representations and native UI comparison on pinned disposable Firefly. M3.0 determines reconciliation creation, modification and undo feasibility. No new live writes were authorized or attempted by this patch.
- Existing-liability financial editing remains restricted; verify backend edit behavior before any expansion. M2.1 foreign amount and converted-mode probes remain pending.
- C5 production performance baseline and prior unconfirmed P3/P6 checks remain open.
