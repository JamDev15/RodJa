import { requireStatementBilling } from "@/lib/require-feature";
import Link from "next/link";
import { ActionForm, type Field } from "@/components/collections/action-form";
import { LogoUpload } from "@/components/collections/logo-upload";
import { Money, Section, SubNav } from "@/components/collections/bits";
import { PropertyPicker } from "@/components/collections/property-picker";
import { centavosToInput } from "@/lib/collections/money";
import { listCaretakers } from "@/lib/collections/caretakers";
import { cyclesForMonth, formatDateOnly, monthOf, todayIn } from "@/lib/collections/calendar";
import { adminPageContext } from "@/lib/collections/page-context";
import { getProfile, scheduleOf } from "@/lib/collections/profile";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { accountHasAdvancedBilling, rulesFor } from "@/lib/collections/advanced";
import { waterTiersToText } from "@/lib/collections/advanced-rules";

const FREQ: Record<string, string> = { EVERY_CYCLE: "every cycle", MONTHLY: "monthly", EVERY_N_MONTHS: "every few months" };

export default async function CollectionsSettingsPage({ searchParams }: { searchParams: Promise<{ propertyId?: string }> }) {
  await requireStatementBilling();
  const sp = await searchParams;
  const { actor, properties, propertyId } = await adminPageContext(sp.propertyId);
  if (!propertyId) redirect("/dashboard/collections");
  const profile = await getProfile(propertyId);
  if (!profile) redirect(`/dashboard/collections?propertyId=${propertyId}`);
  // Setup is only for accounts with advanced billing turned on.
  if (!(await accountHasAdvancedBilling(actor.accountId))) redirect(`/dashboard/collections?propertyId=${propertyId}`);
  const today = todayIn(profile.timezone);
  const cycles = scheduleOf(profile).cycles;
  const units = await prisma.unit.findMany({
    where: { propertyId, removedAt: null },
    orderBy: { unitNumber: "asc" },
    include: { roomBilling: true, recurringCharges: { orderBy: { createdAt: "asc" } }, tenants: { where: { isActive: true }, orderBy: { moveInDate: "asc" } } },
  });
  const caretakers = (await listCaretakers(actor)).filter((c) => c.caretakerProperties.some((p) => p.propertyId === propertyId));
  const example = cyclesForMonth(scheduleOf(profile), "2027-02");
  const custom = profile.setupStyle === "CUSTOM";
  const rules = await rulesFor(profile);
  const isOwner = actor.kind === "ADMIN" && actor.role === "LANDLORD";
  const provider = profile.electricProvider;
  const waterFields: Field[] = custom
    ? [
        { name: "waterEnabled", label: "Charge water monthly", type: "checkbox" as const, defaultValue: profile.waterEnabled },
        { name: "waterMode", label: "How water is charged", type: "select" as const, defaultValue: profile.waterMode, options: [{ value: "PER_HEAD", label: "Same amount for each person in the room" }, { value: "TIERED", label: "First person, then a different amount for each extra person" }] },
        { name: "waterPerHeadCentavos", label: "Water per person (₱)", type: "pesos" as const, defaultValue: centavosToInput(profile.waterPerHeadCentavos), hint: "Used when water is the same amount for each person. 3 people × this amount = the room's water." },
        { name: "waterBaseCentavos", label: "Water for the first person (₱)", type: "pesos" as const, defaultValue: centavosToInput(profile.waterBaseCentavos), hint: "Only used for \"first person, then each extra person\"." },
        { name: "waterPerExtraCentavos", label: "Each extra person (₱)", type: "pesos" as const, defaultValue: centavosToInput(profile.waterPerExtraCentavos) },
        { name: "waterMaxOccupants", label: "Maximum occupants per room", type: "number" as const, defaultValue: String(profile.waterMaxOccupants) },
      ]
    : [
        { name: "waterEnabled", label: "Charge occupant-based water monthly", type: "checkbox" as const, defaultValue: profile.waterEnabled },
        { name: "waterBaseCentavos", label: "Water for 1 occupant (₱)", type: "pesos" as const, defaultValue: centavosToInput(profile.waterBaseCentavos) },
        { name: "waterPerExtraCentavos", label: "Each additional occupant (₱)", type: "pesos" as const, defaultValue: centavosToInput(profile.waterPerExtraCentavos) },
        { name: "waterMaxOccupants", label: "Maximum occupants per room", type: "number" as const, defaultValue: String(profile.waterMaxOccupants) },
      ];
  const electricFields: Field[] = custom
    ? [
        { name: "electricProvider", label: "Electricity provider", type: "text" as const, defaultValue: provider, placeholder: "e.g. VECO, MERALCO, CEBECO" },
        { name: "electricSubmeterEnabled", label: "Bill electricity by room sub-meter", type: "checkbox" as const, defaultValue: profile.electricSubmeterEnabled, hint: "Only needed for twice-monthly statements. For the monthly electric bill (bill ÷ kWh × each room's usage), use the \"Electric bill\" tab above." },
        { name: "electricUnitLabel", label: "Sub-meter unit", type: "text" as const, defaultValue: profile.electricUnitLabel },
        { name: "vecoEnabled", label: `Tenants pay ${provider} directly: track their receipts`, type: "checkbox" as const, defaultValue: profile.vecoEnabled, hint: "Use this instead of sub-meter billing when tenants have their own account with the provider." },
      ]
    : [
        { name: "vecoEnabled", label: `Track ${provider} electricity receipts`, type: "checkbox" as const, defaultValue: profile.vecoEnabled },
      ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">Billing setup</h1>
          <p className="text-sm text-th-muted">Changes apply to statements generated from now on. Issued statements keep their amounts.</p>
          <p className="mt-1 text-sm text-th-muted">
            Only billing is set here. Reminders, when statements are emailed, and electricity-receipt reminders are in{" "}
            <Link href="/dashboard/reminders" className="text-th-accent hover:underline">Reminders › Built-in schedules</Link>.
          </p>
        </div>
        <PropertyPicker properties={properties} value={propertyId} />
      </div>
      <SubNav propertyId={propertyId} active="settings" />

      <Section title="Statement logo">
        <LogoUpload propertyId={propertyId} logoFileId={profile.logoFileId} />
      </Section>

      <Section title="Billing schedule and rules">
        <ActionForm
          url="/api/collections/profile"
          body={{ propertyId }}
          submitLabel="Save settings"
          size="default"
          successMessage="Settings saved"
          fields={[
            { name: "enabled", label: "Statement billing is on for this property", type: "checkbox", defaultValue: profile.enabled },
            { name: "setupStyle", label: "Setup style", type: "select", defaultValue: profile.setupStyle, options: [{ value: "DAWSON", label: "Standard setup (first person + extra person water, VECO receipts)" }, { value: "CUSTOM", label: "Custom (choose your own water and electricity billing)" }], hint: "After changing this, click Save settings to see the matching options." },
            { name: "cycleDays", label: "Billing cycle days", type: "text", defaultValue: cycles.map((c) => c.day).join(", "), hint: `Days of the month, e.g. "15, 30". In February these fall on ${example.map((c) => formatDateOnly(c.cycleDate)).join(" and ")}.` },
            { name: "shortMonthPolicy", label: "When a cycle day doesn't exist in a month", type: "select", defaultValue: profile.shortMonthPolicy, options: [{ value: "LAST_DAY", label: "Use the last day of the month (recommended)" }, { value: "NEXT_MONTH_FIRST", label: "Use the 1st of the next month" }] },
            { name: "generateDaysBefore", label: "Prepare drafts this many days before the cycle date", type: "number", defaultValue: String(profile.generateDaysBefore) },
            { name: "dueDaysAfter", label: "Payment due this many days after the cycle date", type: "number", defaultValue: String(profile.dueDaysAfter) },
            { name: "monthlyCycleKey", label: "Once-a-month items (water, internet) go on", type: "select", defaultValue: profile.monthlyCycleKey, options: cycles.map((c) => ({ value: c.key, label: `The ${ordinal(c.day)} cycle` })) },
            { name: "autoGenerate", label: "Prepare drafts automatically on schedule", type: "checkbox", defaultValue: profile.autoGenerate },
            { name: "requireReview", label: "Hold drafts for my review before issuing", type: "checkbox", defaultValue: profile.requireReview, hint: "Turn off only if you want scheduled statements issued without review." },
            ...waterFields,
            { name: "penaltyEnabled", label: "Add late penalties automatically", type: "checkbox", defaultValue: profile.penaltyEnabled, hint: "Needs a percentage and a grace period. One penalty per unpaid statement, on that statement's own charges — never on earlier balances or penalties." },
            { name: "penaltyPercent", label: "Late penalty (%)", type: "text", defaultValue: profile.penaltyRateBps != null ? String(profile.penaltyRateBps / 100) : "", placeholder: "Awaiting owner decision" },
            { name: "penaltyGraceDays", label: "Grace period (days after due date)", type: "number", defaultValue: profile.penaltyGraceDays != null ? String(profile.penaltyGraceDays) : "", placeholder: "Awaiting owner decision" },
            { name: "penaltyRepeat", label: "How often an unpaid statement is penalised", type: "select", defaultValue: profile.penaltyRepeat, options: [{ value: "ONCE", label: "Once per statement (default)" }, { value: "EACH_CYCLE", label: "Again each later cycle while still unpaid" }], hint: "Repeats are always on the original statement's unpaid charges, never on earlier penalties." },
            { name: "penaltyMaxRepeats", label: "Maximum penalties per statement (when repeating)", type: "number", defaultValue: profile.penaltyMaxRepeats != null ? String(profile.penaltyMaxRepeats) : "", placeholder: "Awaiting owner decision" },
            { name: "prorationPolicy", label: "Partial cycles at move-in / move-out", type: "select", defaultValue: profile.prorationPolicy, options: [{ value: "NONE", label: "Bill the full cycle (default)" }, { value: "DAILY", label: "Prorate rent by days occupied" }, ...(rules.on ? [{ value: "CALENDAR_MONTH_WHOLE_PESO", label: "Monthly rent ÷ days in each calendar month × days, rounded down to the peso" }] : [])], hint: rules.on ? "The calendar-month rule also prorates the water base charge and allowance." : "Applies to rent charged every cycle. Monthly items (water, internet, parking) are never prorated." },
            { name: "meterUnitLabel", label: "Water meter unit", type: "text", defaultValue: profile.meterUnitLabel },
            { name: "meterReadingFrequency", label: "How often readings are taken", type: "text", defaultValue: profile.meterReadingFrequency ?? "", placeholder: "e.g. Every 15th" },
            { name: "meterAllowance", label: "Usage allowance between readings", type: "text", defaultValue: profile.meterAllowance?.toString() ?? "", placeholder: "Awaiting owner decision", hint: "Readings above this are flagged. Leave blank to only record usage." },
            { name: "meterExcessRateCentavos", label: "Excess rate per unit over allowance (₱)", type: "pesos", defaultValue: centavosToInput(profile.meterExcessRateCentavos), placeholder: "Awaiting owner decision", hint: "Proposed excess charges always need your approval before billing." },
            ...electricFields,
            { name: "paymentInstructions", label: "Payment instructions printed on statements", type: "textarea", defaultValue: profile.paymentInstructions ?? "", placeholder: "GCash number, bank account, where to pay cash…" },
          ]}
        />
      </Section>

      {rules.on && (
        <Section title="Advanced billing rules">
          <p className="text-sm text-th-muted">
            Each tenant is billed once a month on their own day (15th or 30th). Drafts are prepared {profile.generateDaysBefore} days ahead and released {profile.distributeDaysBefore} days ahead whether or not they were approved. Reminders go out before, on, and after the due date. Payments are credited when the tenant submits a screenshot, and the bank check is recorded separately.
          </p>
          <ActionForm url="/api/collections/profile/recommended" body={{ propertyId }} toggleLabel="Use the recommended rules" submitLabel="Apply: 15th/30th, D-10 draft, D-7 release, D-3/D0/D+6 reminders, water ₱350/550/750 + ₱35/m³" variant="success" successMessage="Recommended rules applied" />
          <ActionForm
            url="/api/collections/profile"
            body={{ propertyId }}
            submitLabel="Save advanced rules"
            size="default"
            successMessage="Saved"
            fields={[
              { name: "assignedCycleBilling", label: "Bill each tenant once a month on their own billing day", type: "checkbox", defaultValue: profile.assignedCycleBilling, hint: "Set each tenant's day on their Collections page. Tenants without a day are listed, never guessed." },
              { name: "distributeDaysBefore", label: "Release statements this many days before the billing day", type: "number", defaultValue: String(profile.distributeDaysBefore) },
              { name: "autoReleaseDrafts", label: "Release on that day even if nobody approved it", type: "checkbox", defaultValue: profile.autoReleaseDrafts },
              { name: "notifyDraftsAwaiting", label: "Email the office at 8:00 AM when drafts are waiting for approval", type: "checkbox", defaultValue: profile.notifyDraftsAwaiting, hint: "Goes to the owner and every staff login." },
              { name: "friendlyReminderDaysBefore", label: "Friendly reminder: days before the due date (blank = off)", type: "number", defaultValue: profile.friendlyReminderDaysBefore != null ? String(profile.friendlyReminderDaysBefore) : "" },
              { name: "dueDateReminder", label: "Reminder on the due date", type: "checkbox", defaultValue: profile.dueDateReminder },
              { name: "overdueReminderDaysAfter", label: "Overdue reminder: days after the due date (blank = off)", type: "number", defaultValue: profile.overdueReminderDaysAfter != null ? String(profile.overdueReminderDaysAfter) : "", hint: "Sent once, only if an amount is still unpaid. Late penalties are separate (above)." },
              { name: "waterTiersText", label: "Water by occupants — one per line: occupants, monthly ₱, included m³", type: "textarea", rows: 4, defaultValue: waterTiersToText(rules.waterTiers), placeholder: "1, 350, 10\n2, 550, 17\n3, 750, 24", hint: "Used instead of the first-person/extra-person amounts. Excess uses the excess rate above; allowances don't roll over." },
              { name: "requireMeterBaseline", label: "Bill water usage only after a room's starting reading (with photo) is approved", type: "checkbox", defaultValue: profile.requireMeterBaseline },
              { name: "autoAcceptPayments", label: "Accept tenant payment screenshots automatically", type: "checkbox", defaultValue: profile.autoAcceptPayments, hint: "Credited at once; repeated screenshots or reference numbers are held for review. Bank verification stays a separate step." },
              { name: "pettyCashFundCentavos", label: "Petty cash: authorised fund (₱)", type: "pesos", defaultValue: centavosToInput(profile.pettyCashFundCentavos) },
              { name: "pettyCashLowCentavos", label: "Petty cash: tell the owner when the balance is at or below (₱)", type: "pesos", defaultValue: centavosToInput(profile.pettyCashLowCentavos) },
              ...(isOwner
                ? [
                    { name: "commissionPercent", label: "Manager commission on qualifying collections (%) — owner only", type: "text" as const, defaultValue: profile.commissionRateBps != null ? String(profile.commissionRateBps / 100) : "", placeholder: "e.g. 8" },
                    { name: "commissionLabel", label: "Commission is paid to", type: "text" as const, defaultValue: profile.commissionLabel ?? "", placeholder: "e.g. Building manager" },
                  ]
                : []),
            ]}
          />
        </Section>
      )}

      <Section title="Rooms">
        <p className="text-sm text-th-muted">
          Rent is set per room. Choose whether the amount you enter is charged <strong>every cycle</strong> or is the <strong>monthly total split</strong> across the cycles — the app never assumes, so a monthly rent can&apos;t be doubled by mistake.
        </p>
        <div className="space-y-4">
          {units.map((u) => (
            <div key={u.id} className="space-y-3 rounded-xl border border-th-line bg-th-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-th-ink">Room {u.unitNumber}</h3>
                <span className="text-xs text-th-muted">{u.tenants.length ? u.tenants.map((t) => `${t.name} (${t.occupantCount ?? "?"} occupant${t.occupantCount === 1 ? "" : "s"})`).join(", ") : "Vacant — no statements"}</span>
              </div>
              <ul className="space-y-1 text-sm">
                {u.recurringCharges.length === 0 && <li className="text-th-faint">No recurring charges yet.</li>}
                {u.recurringCharges.map((rc) => {
                  const ended = !rc.isActive || (rc.endMonth != null && rc.endMonth < monthOf(today));
                  return (
                    <li key={rc.id} className={`flex flex-wrap items-center justify-between gap-2 ${ended ? "text-th-faint line-through" : "text-th-ink"}`}>
                      <span>
                        {rc.description}: <Money c={rc.amountCentavos} />{" "}
                        {rc.type === "RENT" ? (rc.amountBasis === "MONTHLY_SPLIT" ? "per month, split across cycles" : "every cycle") : FREQ[rc.frequency]}
                        {rc.frequency === "EVERY_N_MONTHS" ? ` (every ${rc.intervalMonths} months)` : ""} · from {rc.startMonth}
                        {rc.endMonth ? ` to ${rc.endMonth}` : ""}
                      </span>
                      {!ended && (
                        <ActionForm url={`/api/collections/recurring/${rc.id}`} toggleLabel="End" fields={[{ name: "endMonth", label: "Last month to bill (blank = stop now)", type: "month" }]} submitLabel="End charge" successMessage="Recurring charge ended" />
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap gap-2">
                <ActionForm
                  url={`/api/collections/rooms/${u.id}`}
                  body={{ action: "add_recurring", type: "RENT", frequency: "EVERY_CYCLE", description: "Room rent" }}
                  toggleLabel="Add rent"
                  submitLabel="Add rent"
                  successMessage="Rent added"
                  fields={[
                    { name: "amountCentavos", label: "Rent amount (₱)", type: "pesos", required: true },
                    { name: "amountBasis", label: "This amount is…", type: "select", options: [{ value: "", label: "Choose…" }, { value: "PER_CYCLE", label: "charged every cycle (twice a month)" }, { value: "MONTHLY_SPLIT", label: "the monthly total, split across both cycles" }] },
                    { name: "startMonth", label: "First month", type: "month", required: true, defaultValue: monthOf(today) },
                  ]}
                />
                <ActionForm
                  url={`/api/collections/rooms/${u.id}`}
                  body={{ action: "add_recurring", amountBasis: "PER_OCCURRENCE" }}
                  toggleLabel="Add internet / parking / other"
                  submitLabel="Add charge"
                  successMessage="Charge added"
                  fields={[
                    { name: "type", label: "Type", type: "select", options: [{ value: "INTERNET", label: "Internet (monthly)" }, { value: "PARKING", label: "Parking" }, { value: "OTHER", label: "Other recurring" }] },
                    { name: "description", label: "Description", type: "text", required: true, placeholder: "e.g. Internet 50 Mbps" },
                    { name: "amountCentavos", label: "Amount (₱)", type: "pesos", required: true },
                    { name: "frequency", label: "How often", type: "select", options: [{ value: "MONTHLY", label: "Monthly" }, { value: "EVERY_CYCLE", label: "Every cycle" }, { value: "EVERY_N_MONTHS", label: "Every few months" }] },
                    { name: "intervalMonths", label: "Every how many months (if every few months)", type: "number", defaultValue: "1" },
                    { name: "startMonth", label: "First month", type: "month", required: true, defaultValue: monthOf(today) },
                  ]}
                />
                <ActionForm
                  url={`/api/collections/rooms/${u.id}`}
                  body={{ action: "settings" }}
                  toggleLabel={custom ? "Meters, account & water override" : "Meter, VECO & water override"}
                  submitLabel="Save room"
                  successMessage="Room saved"
                  fields={[
                    { name: "meterId", label: "Water meter ID", type: "text", defaultValue: u.roomBilling?.meterId ?? "" },
                    ...(profile.electricSubmeterEnabled ? [{ name: "electricMeterId", label: "Electric sub-meter ID", type: "text" as const, defaultValue: u.roomBilling?.electricMeterId ?? "" }] : []),
                    { name: "vecoAccountNumber", label: `${provider} account number`, type: "text", defaultValue: u.roomBilling?.vecoAccountNumber ?? "" },
                    { name: "waterOverrideCentavos", label: "Override monthly water (₱) — blank to use occupants", type: "pesos", defaultValue: centavosToInput(u.roomBilling?.waterOverrideCentavos) },
                    { name: "waterOverrideReason", label: "Reason for the override", type: "text", defaultValue: u.roomBilling?.waterOverrideReason ?? "" },
                  ]}
                />
              </div>
              {(u.roomBilling?.meterId || u.roomBilling?.electricMeterId || u.roomBilling?.vecoAccountNumber || u.roomBilling?.waterOverrideCentavos != null) && (
                <p className="text-xs text-th-muted">
                  {u.roomBilling?.meterId && <>Meter {u.roomBilling.meterId} · </>}
                  {u.roomBilling?.electricMeterId && <>Electric meter {u.roomBilling.electricMeterId} · </>}
                  {u.roomBilling?.vecoAccountNumber && <>{provider} {u.roomBilling.vecoAccountNumber} · </>}
                  {u.roomBilling?.waterOverrideCentavos != null && (
                    <>Water overridden to <Money c={u.roomBilling.waterOverrideCentavos} /> ({u.roomBilling.waterOverrideReason})</>
                  )}
                </p>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Caretakers">
        <p className="text-sm text-th-muted">Caretakers sign in at the normal login page and can only enter meter readings. They can&apos;t see payments, balances or reports.</p>
        <ul className="space-y-2 text-sm">
          {caretakers.length === 0 && <li className="text-th-faint">No caretakers yet.</li>}
          {caretakers.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-th-line bg-th-surface px-3 py-2">
              <span className="text-th-ink">{c.name} · <span className="text-th-muted">{c.email}</span></span>
              <ActionForm url={`/api/collections/caretakers/${c.id}`} method="DELETE" submitLabel="Remove" variant="outline" successMessage="Caretaker removed" />
            </li>
          ))}
        </ul>
        <ActionForm
          url="/api/collections/caretakers"
          body={{ propertyIds: [propertyId] }}
          toggleLabel="Add caretaker"
          submitLabel="Create caretaker login"
          successMessage="Caretaker added"
          fields={[
            { name: "name", label: "Name", type: "text", required: true },
            { name: "email", label: "Email (their login)", type: "text", required: true },
            { name: "password", label: "Temporary password (8+ characters)", type: "text", required: true },
          ]}
        />
      </Section>
    </div>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

