# Advanced billing rules

An optional rule set for statement billing. It is off for every account; a platform admin turns it on per account (Admin › Accounts › *Turn on advanced billing*). With the switch off, nothing below applies and the property keeps the standard collections behavior. Settings stay saved, so turning it back on restores them.

## Turning it on

1. **Admin › Accounts › (account) › Turn on advanced billing.**
2. As the owner: **Collections › Setup › Advanced billing rules › Use the recommended rules.** This applies everything in the table below to the property.
3. **Each tenant:** go to Collections › (tenant) › *Billing day, occupants & exemption* and choose the 15th or the 30th. Tenants without a day are listed when drafts are prepared, never guessed.
4. **Rent per room:** add the agreed monthly rent as *the monthly total*. Internet and parking go per room with a start month.
5. **Meters:** add the meter IDs, then the caretaker records each room's starting reading with a photo. The office approves each room separately on the Water page.

## What the recommended rules do

| Rule | Behavior |
|---|---|
| Billing day | Each tenancy is billed once a month on its own day, the 15th or the 30th. In February the 30th becomes the 28th, or the 29th in a leap year. The period runs from the billing day to the day before the same day next month. |
| Schedule | The draft is prepared on D-10. It is released on D-7 whether or not it was approved, and the statement records which happened (`releaseMode` MANUAL / AUTO, `approvedAt`/`approvedBy`). The due date is D0. |
| Approval | The owner or staff approve one draft at a time, or several together. A batch skips drafts that need an individual look: no rent, missing water, or an open water question. The office is emailed at 8:00 AM PH when drafts are waiting. |
| Reminders | Friendly on D-3, due date on D0, and one overdue reminder on D+6. Each is sent once per statement, and only while an amount is still asked for. Payments under review are not asked for again. Late penalties stay off. |
| Proration | Monthly amount ÷ days in each calendar month × days occupied, summed and rounded down to the whole peso. The water base charge is prorated the same way, and so is the allowance (to 3 decimals). |
| Water | 1 occupant ₱350 for 10 m³, 2 occupants ₱550 for 17 m³, 3 occupants ₱750 for 24 m³, plus ₱35/m³ over the allowance. Allowances don't roll over. Excess is billed only after the office approves it. |
| Baselines | A room's usage is billable only after its starting reading (with photo) is approved. A correction stays aside until it is approved. Issued statements affected by a correction are flagged in the audit log and never changed. |
| Missed readings | If more than 45 days pass since the last reading, the excess is flagged as a missed interval. The base charge continues. The office can only bill a documented amount with its basis, or reject it. |
| Skipped meters | The caretaker can skip a room with a reason. It is flagged on the Water page, and the other rooms carry on. |
| Payments | A tenant's screenshot is accepted and credited at once. A repeated screenshot or reference number, cash, or an unusually large amount is held for review instead. Bank verification is a separate record (NOT_CHECKED / VERIFIED / DISCREPANCY). Cash records who received it, and verification needs the deposit slip. |
| Commission | Reports › Manager commission. 8% of rent, water, internet and parking money in the month it is applied, plus advance rent when received (counted once). Reversals are listed for the owner and never deducted. Only the owner changes the rate. |
| Petty cash | The authorized fund is ₱10,000. The owner is emailed once when the balance reaches ₱2,000, with the amount needed to replenish. |

The caretaker screen is in simple Bisaya/Cebuano with large numbers. It goes one room at a time: previous reading and date, new reading, usage, save and next. It warns about a lower reading and offers a skip.

## New account with the same features

Admin › Accounts › (account) › **New account with same features**, or `scripts/clone-account-features.ts`. This copies:

- the plan
- the advanced billing switch
- account preferences and feature switches
- checklist templates
- optionally, properties, rooms and their billing setup (rooms start vacant, numbering restarts)

It never copies tenants, payments, statements, readings, files or staff logins.

## Code

- Rules (pure, unit-tested): `lib/collections/advanced-rules.ts`
- Account switch and per-property rules: `lib/collections/advanced.ts`
- Daily release, approval email and reminders: `lib/collections/advanced-jobs.ts` (called from the collections sweep)
- Baselines and skips: `lib/collections/baselines.ts`
- Commission: `lib/finance/reports.ts`
- Clone: `lib/admin-clone-account.ts`
- Migration: `prisma/migrations/20261218000000_advanced_billing_rules` (additive only)
- Tests: `tests/collections/advanced-rules.test.ts`, `tests/collections/advanced.integration.test.ts`

## Not built yet (Phase B/C)

- VECO day-3/day-7 per-room due dates
- Move-out documents (waiting for the owner's SOP)
- Consolidated owner report
- Flat-amount penalties and deferrals
- Editable expense categories with a capital-improvement flag
- Urgent-maintenance alerts
- Messenger
