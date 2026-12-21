import { auth } from "@/lib/auth";
import { RestartTourButton } from "@/components/onboarding/restart-tour-button";
import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate, getMonthLabel } from "@/lib/utils";
import { tenantPortalBilling, latestTrackerMonth } from "@/lib/tenant-bills";
import { PaymentHistoryList } from "@/components/tenant/payment-history";
import { latestPaymentDecision } from "@/lib/tenant-payments";
import { PaymentBadge } from "@/components/dashboard/payment-badge";
import { CreditCard, Home, Phone, AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { getProfile } from "@/lib/collections/profile";
import { loadTenantLedger } from "@/lib/collections/ledger";
import { todayIn } from "@/lib/collections/calendar";
import { formatCentavos } from "@/lib/collections/money";
import { MessageSquare, Users } from "lucide-react";
import { isUnread } from "@/lib/operations/messages";
import { PaymentMethodsList } from "@/components/payments/payment-methods-list";
import { paymentMethodsFor } from "@/lib/payment-methods";

export default async function TenantDashboardPage() {
  const session = await auth();
  const tenantId = (session?.user as any)?.tenantId;

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      unit: { include: { property: { include: { account: true } } } },
      payments: { orderBy: { createdAt: "desc" }, take: 24 },
    },
  });

  if (!tenant) return null;

  const account = tenant.unit.property.account;
  const methods = await paymentMethodsFor(account.id);
  const overduePayments = tenant.payments.filter((p) => p.status === "late");

  // Properties on statement billing show the live balance from the
  // collections ledger instead of the legacy one-payment-per-month card.
  const profile = await getProfile(tenant.unit.propertyId);
  const billing = profile?.enabled ? await loadTenantLedger(prisma, tenant.id, todayIn(profile.timezone)) : null;
  // Otherwise, unpaid bills on the Monthly Bill Tracker (what the invoice showed).
  const portal = billing ? null : await tenantPortalBilling(tenant.id);
  const bills = portal?.bills ?? [];
  const currentPayment = portal?.currentPayment;
  const rentAmount = portal?.rentAmount ?? 0;
  const billsTotal = bills.reduce((s, b) => s + b.total, 0);
  const waiting = tenant.payments.find((p) => p.status === "submitted");
  const decision = await latestPaymentDecision(tenant.id);
  // Everything paid: still show the month's full bills (rent, electricity, water…).
  const latest = !billing && bills.length === 0 && rentAmount === 0 ? await latestTrackerMonth(tenant.id) : null;
  const tracker = latest && latest.balance <= 0.004 ? latest : null;
  const showWelcome = billing ? billing.outstandingCentavos === 0 && billing.creditCentavos === 0 : bills.length === 0 && !tracker && rentAmount === 0 && !waiting && overduePayments.length === 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-th-ink">Hi, {tenant.name.split(" ")[0]}! 👋</h1>
        <p className="text-th-faint text-sm">{tenant.unit.property.name} · Unit {tenant.unit.unitNumber}</p>
      </div>

      {showWelcome && (
        <section className="rounded-xl border border-th-line bg-th-surface p-5">
          <h2 className="font-semibold text-th-ink">Welcome to your tenant portal</h2>
          {tenant.depositPaid && <p className="mt-1 text-sm text-th-muted">Your security deposit has been recorded as paid.</p>}
          <p className="mt-1 text-sm text-th-muted">{billing ? "Your landlord’s statements will appear here when issued." : "Your rent bill will appear here three days before its due date."}</p>
        </section>
      )}

      {/* The landlord's answer on the last payment sent */}
      {decision?.outcome === "approved" && (
        <div className="flex items-start gap-3 rounded-xl border border-th-paid/30 bg-th-paid-soft p-4">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-th-paid" />
          <div>
            <p className="text-sm font-medium text-th-paid">Payment approved</p>
            <p className="mt-0.5 text-xs text-th-muted">Your payment of {formatCurrency(decision.amount)} for {getMonthLabel(decision.month)} was approved on {formatDate(decision.at)}. Thank you!</p>
          </div>
        </div>
      )}
      {decision?.outcome === "rejected" && (
        <div className="flex items-start gap-3 rounded-xl border border-th-danger/30 bg-th-danger-soft p-4">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-th-danger" />
          <div>
            <p className="text-sm font-medium text-th-danger">Payment not accepted</p>
            <p className="mt-0.5 text-xs text-th-muted">Your payment of {formatCurrency(decision.amount)} for {getMonthLabel(decision.month)} wasn&apos;t accepted{decision.reason ? `: ${decision.reason}` : "."}</p>
            <Link href="/tenant/pay" className="mt-2 inline-block text-xs font-medium text-th-accent underline">Send payment again</Link>
          </div>
        </div>
      )}

      {billing && !showWelcome && (
        <Link href="/tenant/billing" className="block rounded-xl border border-th-line bg-th-surface p-5">
          <p className="text-xs text-th-faint mb-1">{billing.creditCentavos > billing.outstandingCentavos ? "Credit on your account" : "Balance due"}</p>
          <p className="text-3xl font-bold text-th-ink">{formatCentavos(Math.abs(billing.netBalanceCentavos))}</p>
          {billing.overdueCentavos > 0 && <p className="mt-1 text-sm text-th-danger">{formatCentavos(billing.overdueCentavos)} is past due</p>}
          <span className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-th-brand py-2.5 text-sm font-medium text-th-on-brand">
            <CreditCard className="h-4 w-4" /> Statements &amp; payments
          </span>
        </Link>
      )}

      {billing && <HouseholdAndMessages tenantId={tenant.id} />}

      {/* Overdue Alert */}
      {!billing && overduePayments.length > 0 && (
        <div className="rounded-xl border border-th-danger/30 bg-th-danger-soft p-4 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-th-danger shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-th-danger">Overdue Payment</p>
            <p className="text-xs text-th-danger/80 mt-0.5">You have {overduePayments.length} overdue payment{overduePayments.length > 1 ? "s" : ""}. Please settle immediately.</p>
          </div>
        </div>
      )}

      {/* Unpaid bills (Monthly Bill Tracker) */}
      {!billing && bills.length > 0 && (
        <div className="rounded-xl border border-th-line bg-th-surface p-5">
          <p className="text-xs text-th-faint mb-1">Amount due</p>
          <div className="flex items-end justify-between">
            <p className="text-3xl font-bold text-th-ink">{formatCurrency(billsTotal)}</p>
            {waiting && <PaymentBadge status="submitted" />}
          </div>
          <div className="mt-3 space-y-3">
            {bills.map((b) => (
              <div key={b.ledgerId} className="rounded-lg bg-th-raised p-3 text-sm">
                <p className="mb-1 flex justify-between font-medium text-th-ink"><span>{b.monthLabel}</span><span className={`text-xs font-normal ${b.dueDate < new Date() ? "text-th-danger" : "text-th-muted"}`}>Due {formatDate(b.dueDate)}</span></p>
                {b.items.map((i) => (
                  <p key={i.label} className="flex justify-between gap-2 text-th-muted"><span>{i.label} <span className="text-xs text-th-due">{i.waiting ? "waiting for approval" : "not paid"}</span></span><span className="tabular-nums">{formatCurrency(i.amount)}</span></p>
                ))}
                {b.paid.map((i) => (
                  <p key={`paid-${i.label}`} className="flex justify-between gap-2 text-th-faint"><span>{i.label} <span className="text-xs text-th-paid">✓ Paid</span></span><span className="tabular-nums">{formatCurrency(i.amount)}</span></p>
                ))}
                {b.invoiceUrl && <a href={b.invoiceUrl} className="mt-1 inline-block text-xs text-th-accent hover:underline">View invoice</a>}
              </div>
            ))}
          </div>
          {waiting && !bills.some((b) => b.items.some((i) => !i.waiting)) ? (
            <p className="mt-4 text-center text-sm text-th-muted">Your payment is waiting for your landlord&apos;s approval.</p>
          ) : (
            <Link href="/tenant/pay" className="flex items-center justify-center gap-2 w-full mt-4 rounded-lg bg-th-brand py-2.5 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover transition-colors">
              <CreditCard className="h-4 w-4" />
              Pay Now
            </Link>
          )}
        </div>
      )}

      {/* This month's bills, all paid (or the latest month with bills) */}
      {tracker && (
        <div className="rounded-xl border border-th-line bg-th-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-th-faint mb-1">{tracker.monthLabel} bills</p>
              <p className="text-3xl font-bold text-th-ink">{formatCurrency(tracker.total)}</p>
            </div>
            {tracker.balance <= 0.004 ? <span className="rounded-full bg-th-paid-soft px-2.5 py-0.5 text-xs font-medium text-th-paid">Paid</span> : waiting ? <PaymentBadge status="submitted" /> : <PaymentBadge status="pending" />}
          </div>
          <div className="mt-3 space-y-1.5 rounded-lg bg-th-raised p-3 text-sm">
            {tracker.lines.map((l) => (
              <p key={l.label} className="flex justify-between gap-3 text-th-muted">
                <span>{l.label}</span>
                <span className="tabular-nums">
                  {formatCurrency(l.amount)}
                  <span className={`ml-2 text-xs ${l.settled ? "text-th-paid" : "text-th-due"}`}>{l.settled ? "✓ Paid" : `${formatCurrency(l.balance)} left`}</span>
                </span>
              </p>
            ))}
          </div>
          <p className="text-xs text-th-faint mt-2">{tracker.balance <= 0.004 ? "All paid. Thank you!" : `Due: ${formatDate(tracker.dueDate)}`}</p>
        </div>
      )}

      {/* No bills on the tracker yet: the rent */}
      {!billing && bills.length === 0 && !tracker && rentAmount > 0 && <div className="rounded-xl border border-th-line bg-th-surface p-5">
        <p className="text-xs text-th-faint mb-1">This Month&apos;s Rent</p>
        <div className="flex items-end justify-between">
          <p className="text-3xl font-bold text-th-ink">{formatCurrency(rentAmount)}</p>
          {currentPayment && <PaymentBadge status={currentPayment.status} />}
        </div>
        {portal?.dueDate && <p className="text-xs text-th-faint mt-1">Due: {formatDate(portal.dueDate)}</p>}
        {(!currentPayment || ["pending", "late"].includes(currentPayment?.status ?? "")) && (
          <Link
            href="/tenant/pay"
            className="flex items-center justify-center gap-2 w-full mt-4 rounded-lg bg-th-brand py-2.5 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover transition-colors"
          >
            <CreditCard className="h-4 w-4" />
            Pay Now
          </Link>
        )}
      </div>}

      {!showWelcome && (
        <div className="rounded-xl border border-th-line bg-th-surface p-5 space-y-3">
          <h2 className="text-sm font-semibold text-th-ink">Payment Details</h2>
          <PaymentMethodsList methods={methods} compact />
        </div>
      )}

      {/* Payment history (latest few; the History tab has everything) — both billing ways */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-th-ink">Payment History</h2>
          <Link href="/tenant/history" className="text-xs text-th-accent hover:underline">See all →</Link>
        </div>
        <PaymentHistoryList tenantId={tenant.id} take={3} />
      </div>

      {/* Unit Info */}
      <div className="rounded-xl border border-th-line bg-th-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold text-th-ink">Unit Info</h2>
        <div className="flex items-center gap-2 text-sm text-th-muted">
          <Home className="h-4 w-4" />
          Unit {tenant.unit.unitNumber} · {tenant.unit.property.name}
        </div>
        <div className="flex items-center gap-2 text-sm text-th-muted">
          <Phone className="h-4 w-4" />
          Landlord: {account.ownerName} · {account.phone ?? account.email}
        </div>
      </div>
      <div className="pt-2 text-center">
        <RestartTourButton tour="tenant" label="Show me around" variant="link" />
      </div>
    </div>
  );
}

/** Phase 2 (properties with statement billing on): household names and messages. */
async function HouseholdAndMessages({ tenantId }: { tenantId: string }) {
  const [occupants, threads] = await Promise.all([
    prisma.occupant.findMany({ where: { tenantId, movedOutOn: null }, select: { id: true, name: true, relationship: true }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),
    prisma.messageThread.findMany({ where: { tenantId }, select: { lastMessageAt: true, lastSenderRole: true, adminReadAt: true, tenantReadAt: true } }),
  ]);
  const unread = threads.filter((t) => isUnread(t, "TENANT")).length;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Link href="/tenant/messages" className="rounded-xl border border-th-line bg-th-surface p-4">
        <MessageSquare className="h-5 w-5 text-th-accent" />
        <p className="mt-2 text-sm font-medium text-th-ink">Messages</p>
        <p className="text-xs text-th-faint">{unread ? `${unread} new repl${unread === 1 ? "y" : "ies"}` : "Write to the office"}</p>
      </Link>
      <div className="rounded-xl border border-th-line bg-th-surface p-4">
        <Users className="h-5 w-5 text-th-accent" />
        <p className="mt-2 text-sm font-medium text-th-ink">Household</p>
        <p className="text-xs text-th-faint">{occupants.length ? occupants.map((o) => o.name).join(", ") : "Not recorded yet"}</p>
      </div>
    </div>
  );
}
