# Owner dashboard feature audit — 2026-12-27

## Scope and method

Reviewed the live owner account dashboard and the source at main commit `5bfcbb23a401d822ea63358b7fc8be4ec0da9043`. Read-only navigation checks loaded 34 distinct dashboard destinations (including Home); no payments, SMS/email, account toggles, deletes or live business records were submitted or altered. Page-load checks are not end-to-end write tests.

| Area | Live routes opened | Disposition |
|---|---|---|
| Home | /dashboard | Keep summary and quick actions. The top rent-only summary and all-bills table differ in scope; clarify labels in a follow-up. |
| Properties | /properties, /properties/new | Keep property and room management. |
| Tenants | /tenants, /tenants/new | Keep current, moved-out, deleted and tenant creation. |
| Maintenance | /operations, /contracts, /operations/maintenance, /operations/tenancies, /operations/checklists | Keep: tenancy lifecycle, contracts, repair requests and checklists have different operations. |
| Listings | /listings | Keep optional feature; switch off per account if unused. |
| Collection | /unpaid, /payments, /collections | Keep overdue list, payment review/history and statement issuance. These have different records and operations. |
| Utilities | /collections/water, /collections/electric-bill, /operations/expenses, /operations/petty-cash, /operations/utilities | Keep tenant meter billing, outgoings, cash register and building invoices distinct. Consolidate repeated monthly electric form on the legacy sub-meter page where the canonical page supports the same workflow. |
| Communications | /operations/inbox, /channels, /operations/announcements | Keep private threads, group chat and broadcast notices separate. |
| Reminders | /automations, /workflows, /reminders, /messages | Keep unique custom, sequenced, built-in and delivery history controls; warn about overlapping configured schedules. |
| Analytics & reports | /analytics, /operations/reports | Keep visual insights and data export separate; /export already redirects to Reports. |
| Settings & help | /settings, /help, /billing, /settings/payment-methods, /settings/activity, /settings/features | Keep subscription billing separate from tenant payments. Optional features should be hidden using feature controls, not by deleting shared data or removing supported functionality. |

## Fixes in this branch

- Bill-reminder quick setup now retires obsolete and duplicate wizard-generated schedules for selected bill types (including a changed day, disabled due-date reminder, and disabled overdue repeat). It retains old rows/history, preserves differently named custom rules and unrelated bills/accounts, and saves in one serializable transaction.
- Built-in itemized reminder sweep now honors the Reminders feature-off setting, as the other built-in reminder sweep already did.
- Custom reminders page surfaces an overlap warning when built-in and due-date custom rules are both active.
- Sub-meter readings page uses a link to the canonical monthly Electric bill screen instead of a duplicate shared bill form and compact history for eligible statement-mode properties. Special per-room and own-bill modes remain intact; pending-charge approval, individual readings and history stay available.

## Verification and limits

- Live navigation checks: 34 unique destinations opened. No page-level error was observed in the checked headings.
- Local mocked persistence regression checks exercised the amended setup function: repeated save, replacement/retirement, preservation of other records and invalid inputs.
- TypeScript transpile diagnostics were clear for the six changed application/test source files; this is syntax validation, not a complete type check/build.
- Added database-backed regression coverage in the existing bill-reminders integration test suite.
- Full build, database integration tests and modified-route UI tests remain required on a preview/staging deployment before merging. No production database or production deployment was changed by the audit.
- Current account has active custom rules and active built-in reminders; confirm the intended timing, channels and recipient coverage before disabling existing live configurations. They are not necessarily equivalent on every day or channel.
