# Dawson Residences billing audit and launch checklist

This audit compares the Dawson functional requirements PDF and Byron’s 27-question reply with Tenant Hub’s main branch at `fdf5607`. Byron’s reply supersedes the earlier assumption of rent twice per month. Statuses describe code and configuration capabilities. Byron’s live account, tenant agreements, and database configuration require a separate verification.

## Phase 1 audit

| ID | Requirement | Finding |
| --- | --- | --- |
| BILL-01, reply 1–7 | One full monthly rent per tenancy, assigned 15th or 30th, monthly service period, drafts, review and release | Existing property-wide cycles could charge or split rent across both dates. This is the launch gap addressed in this change. The existing statement PDF, tenant portal, numbering and email can be reused. |
| BILL-02, reply 1, 4 | Monthly recurring rent, internet, water and optional parking | Recurring room charges and month deduplication exist. The assigned cycle must carry the tenant’s monthly items together. |
| BILL-03, reply 12 | ₱350 plus ₱200 per additional occupant, up to four, preserve signed terms | Existing tiered pricing and reasoned room charge override. Added a tenancy-level signed-lease water amount. Confirm the signed amount for each room before activating. |
| BILL-04, reply 11–13 | Monthly caretaker readings, allowance, ₱35/m³ excess and approval | Existing meter IDs, history, subtraction, allowance alert, approved excess charge and void-with-reason. The reply gives only a two-occupant example implying 17 m³ for that example. Added tenancy-level signed allowance and excess-rate overrides. The full allowance schedule and actual signed exceptions are unconfirmed. Direct camera, per-reading photos, room-by-room capture and OCR are additional work. |
| BILL-05, reply 15–16 | Full and partial payments, proof, review, oldest first, credit and audit | Existing manual review, allocation, carry-forward, proof and PDF receipts. Updated the tenant upload acknowledgment to “Thank you for your payment!” Cash evidence and deposit approval workflow, optional automatic acceptance, and pending-proof treatment in tenant-facing totals/reminders require additional work. Keep manual review for launch. |
| BILL-06, reply 8–10 | Late penalties configurable and off for launch | Existing percentage, grace period, recurrence, exemptions, reductions and waivers. Configure off for Dawson. |
| BILL-07, reply 2, 5, 7 | Itemized statement, prior balance, credits, due date, PDF and sequential numbers | Existing. Configure statement and receipt prefixes and payment instructions. Check issued PDFs and dashboard using sample payments and prior balances. |
| BILL-08, reply 14 | Tenant VECO accounts and receipt verification separate from building expenses | Existing direct-pay receipt tracking, upload, verification and reminder sweep with property-wide cutoff. Per-room due dates and +3/+7-day escalation require additional work. Common-area electricity can be recorded as a building utility expense. |
| BILL-09 | Billing dashboard and filters | Existing collections figures, overdue accounts, payment queue, missing VECO and meter alerts. |
| BILL-10 | Private browser tenant access, billing history and evidence uploads | Existing tenant login, published statements, balances, and payment and VECO uploads. Verify with a test tenant and a second tenant to check isolation. |

## Operations and finance audit

| IDs | Existing capability | Remaining Dawson-specific work |
| --- | --- | --- |
| TEN-01/02 | Tenancies, private occupant IDs/photos, customizable move-in checklist, deposits and advance rent | Apply advance rent toward the first month through the existing deposit workflow. Set retention policy and role assignments. |
| TEN-03 | Lease terms, signed files, expiry reminders and e-signing elsewhere in Tenant Hub | Use print-sign-upload for Dawson’s lease. A signed renewal does not automatically change recurring rent. |
| TEN-04, reply 18–21 | Move-out workflow, inspections, final meter reading, damages, deposit settlement and vacancy recorded with a debt note | Import Dawson’s actual approved SOP/forms when provided. Owner-only refund approval, 30-day refund tracking and protected ID export/deletion after one year are separate changes. |
| MNT-01/02, reply 22–23 | Tenant requests, photos and statuses, assignment, caretaker work, owner notifications and private notes | Initial repair submissions notify the owner. Bradley-specific immediate urgent escalation and tenant follow-up comments/photo uploads remain gaps. |
| COM-01 / ADM-01 | Private messages, announcements, and operations/collections dashboards | Verify unread badges and staff settings. Messenger depends on official Page permissions, Meta approval and tenant consent. |
| FIN-01/02 | Operating expenses, receipts, building water/electric bills and meter records | Added cash payments received by month and collection shortfall to the existing water billed/master bill and meter comparison report. Editable categories, capital expense classification and the consolidated owner report remain gaps. |
| FIN-03 | Office petty-cash ledger, receipts and running balance | Sole custodian role, ₱10,000 float, ₱2,000 alert with pending-replenishment deduplication, and weekly physical reconciliation remain gaps. |
| FIN-04/05 | Downloadable monthly financial reports and audit history | Automatic Dawson consolidated owner email and additional MCWD metrics remain gaps. Keep individual tenant VECO payments out of landlord reporting. |

Byron identified OCR, Messenger, advanced reporting and workflow extras as optional. Mobile browsers can request the rear camera through a file capture control. Room-linked uploads, next-room navigation and device checks on Jojo’s Android or iPhone would still need implementation. Manual entry can launch first, with OCR evaluated separately once sample meter photos are available. The billing launch does not depend on a Meta connection, OCR vendor, or another paid messaging service. Exact cost and timing for remaining workflows depend on scope and service plans.

## Release boundaries

- Automatic statements and emails run through the existing daily collections job. The release audit distinguishes advance approval, automatic fallback, and manual issue. Approval reminders and overdue notices specific to Dawson still need work.
- Submitted payment proofs continue through manual review. Until the requested pending-proof presentation is built, review that queue before live release. A safe follow-up would show a separate amount under review and the amount tenants should pay now, with issued balances preserved and rejected proofs returning to the payable balance.
- Dawson’s account, production migrations, actual room/tenant assignments, historical balances, signed terms, and email delivery have not been verified. No production data was changed by this audit.

## Account setup and acceptance

- [ ] Verify the Dawson property belongs to Byron’s account and invite Bradley and Jojo with the appropriate office and caretaker roles.
- [ ] Reconcile the 18 units, active tenancies, signed monthly rent, occupant counts, due-day assignments, VECO reference numbers and water meter IDs. Confirm one active tenant record per billable room.
- [ ] Agree the first billing month, reconcile opening balances/payments, and keep automatic draft preparation off during setup.
- [ ] Set **First month for one monthly statement per tenant** in Collections → Setup. Open each tenant in the Rooms section to assign their 15th/30th cycle. Confirm one rent entry at the full monthly amount per room. Configure once-monthly internet and tiered water on the same statement.
- [ ] Set due-date offset to zero, draft preparation to 10 days before due date, release to 7 days before, and February to the last day of the month. “Hold drafts for my review” makes approval required for automatic release. Clear it to allow scheduled fallback for unapproved drafts. The existing daily job targets 8:00 a.m. Philippine time. Confirm production cron and email delivery. The release date follows the schedule, and delivery time depends on the cron and email provider.
- [ ] Keep penalties off. Set monthly meter reading frequency. Enable the ₱35/m³ excess rate only after signed thresholds and exceptions have been verified. Use caretaker readings and approved excess proposals for Dawson’s tiered water.
- [ ] Turn on VECO receipt tracking and configure the launch cutoff with Byron. Record the common-area VECO bill separately.
- [ ] Preview one 15th statement and one 30th statement. Check rent appears once, water and internet appear together with rent, and the covered period extends through the day before the next monthly cycle. Check February in normal and leap years.
- [ ] Review a sample advance credit, approved partial payment, pending proof, rejected proof, and historical tenancy. Confirm the known limitation for pending proof before using automatic release with live tenants.
- [ ] Review one scheduled release, one unapproved automatic release if enabled, and a retry without duplicate balances or email. Verify tenant portal visibility, due dates, PDF and email after release.
- [ ] Apply the repository migrations to the correct database and verify the first live drafts with Byron before enabling automatic release.
