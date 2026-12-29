import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { statementBillingVisibility } from "@/lib/statement-billing-visibility";
import { formatCurrency, formatDate } from "@/lib/utils";
import { addMonths } from "@/lib/billing";
import { AccountActions } from "../account-actions";
import { SmsSenderForm } from "../sms-sender-form";
import { defaultSenderName } from "@/lib/sms";
import { customDetails, setupFeeOn } from "@/lib/custom-plan-details";

/** Platform admin: one owner account — who they are, their plan and billing, properties and tenants. */
export default async function AdminAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await prisma.account.findUnique({
    where: { id },
    include: {
      plan: true,
      properties: { orderBy: { name: "asc" }, select: { id: true, name: true, address: true, _count: { select: { units: { where: { removedAt: null } } } } } },
      users: { select: { id: true, name: true, email: true, role: true } },
    },
  });
  if (!account) notFound();

  const [activeTenants, deletedTenants, bills] = await Promise.all([
    prisma.tenant.count({ where: { isActive: true, deletedAt: null, unit: { property: { accountId: id } } } }),
    prisma.tenant.count({ where: { deletedAt: { not: null }, unit: { property: { accountId: id } } } }),
    prisma.billingRecord.findMany({ where: { accountId: id }, orderBy: { dueDate: "desc" }, take: 12 }),
  ]);
  // Guarded: the page still loads if the sender-name table isn't there yet.
  const smsSender = await prisma.smsSenderName
    .findUnique({ where: { accountId: id }, select: { name: true } })
    .then((r) => r?.name ?? null)
    .catch(() => null);
  const ownGateway = await prisma.smsGateway
    .findUnique({ where: { accountId: id }, select: { apiKeyLast4: true, senderName: true } })
    .catch(() => null);
  const statementBilling = await statementBillingVisibility(id);
  const custom = customDetails(account.plan);
  const lastPaid = bills.find((b) => b.status === "paid");
  const paidUntil = lastPaid ? addMonths(lastPaid.dueDate, 1) : null;

  const row = (label: string, value: React.ReactNode) => (
    <div className="flex justify-between gap-4 py-2 text-sm"><span className="text-th-muted">{label}</span><span className="text-right text-th-ink">{value}</span></div>
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <Link href="/admin/accounts" className="text-sm text-th-muted hover:text-th-ink">← Accounts</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-th-ink">{account.name}</h1>
          <p className="mt-1 text-sm text-th-muted">{account.email}{account.phone ? ` · ${account.phone}` : ""}</p>
        </div>
        <AccountActions accountId={account.id} accountName={account.name} accountEmail={account.email} isActive={account.isActive} lifetimeAccess={account.lifetimeAccess} advancedBilling={account.advancedBilling} statementBillingVisible={statementBilling.visible} activeStatementBilling={statementBilling.activeBilling} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface px-4">
          {row("Owner", account.ownerName || "—")}
          {row("Login email", account.email)}
          {row("Status", account.isActive ? "Active" : "Suspended")}
          {row("Plan", `${account.plan.name}${account.plan.price ? ` · ${formatCurrency(account.plan.price)}/month` : ""}`)}
          {custom && row("Tenant limit", account.plan.maxTenants < 0 ? "No limit" : account.plan.maxTenants)}
          {custom && row("Texts agreed a month", custom.monthlyTexts?.toLocaleString("en-PH") ?? "Not set")}
          {row("Paid until", account.lifetimeAccess ? "Lifetime" : paidUntil ? formatDate(paidUntil) : account.trialEndsAt ? `Trial to ${formatDate(account.trialEndsAt)}` : "—")}
          {row("Advanced billing rules", account.advancedBilling ? "On" : "Off")}
          {row("Statements & billing menu", statementBilling.visible ? "Visible" : "Hidden")}
          {statementBilling.activeBilling && row("Statement billing", "Active property — menu protected")}
          {row("Joined", formatDate(account.createdAt))}
        </section>
        <section className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface px-4">
          {row("Properties", account.properties.length)}
          {row("Units", account.properties.reduce((s, p) => s + p._count.units, 0))}
          {row("Active tenants", activeTenants)}
          {row("Deleted tenants", deletedTenants)}
          {row("Staff logins", account.users.length)}
        </section>
      </div>

      {custom?.note && (
        <section className="rounded-xl border border-th-line bg-th-surface p-4">
          <h2 className="text-sm font-semibold text-th-ink">Custom plan note (private)</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-th-muted">{custom.note}</p>
        </section>
      )}

      {ownGateway ? (
        <p className="rounded-xl border border-th-line bg-th-surface p-4 text-sm text-th-muted">
          This landlord texts through their own Semaphore account (key ending {ownGateway.apiKeyLast4}
          {ownGateway.senderName ? `, sender ${ownGateway.senderName}` : ", their default sender"}). The sender name below only applies if they disconnect it.
        </p>
      ) : null}
      <SmsSenderForm accountId={account.id} current={smsSender} fallback={defaultSenderName()} />

      <section className="space-y-2">
        <h2 className="font-semibold text-th-ink">Properties</h2>
        {account.properties.length === 0 ? <p className="text-sm text-th-muted">None yet.</p> : (
          <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
            {account.properties.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 px-4 py-2 text-sm"><span className="text-th-ink">{p.name}<span className="block text-xs text-th-muted">{p.address}</span></span><span className="text-th-muted">{p._count.units} units</span></li>
            ))}
          </ul>
        )}
      </section>

      {account.users.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold text-th-ink">Staff and caretakers</h2>
          <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
            {account.users.map((u) => <li key={u.id} className="flex justify-between gap-3 px-4 py-2 text-sm"><span className="text-th-ink">{u.name}</span><span className="text-th-muted">{u.email} · {u.role.toLowerCase()}</span></li>)}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold text-th-ink">Subscription bills</h2>
        {bills.length === 0 ? <p className="text-sm text-th-muted">No bills yet.</p> : (
          <ul className="divide-y divide-th-line rounded-xl border border-th-line bg-th-surface">
            {bills.map((b) => (
              <li key={b.id} className="flex flex-wrap justify-between gap-3 px-4 py-2 text-sm">
                <span className="text-th-ink">{b.period}<span className="block text-xs text-th-muted">Due {formatDate(b.dueDate)}{b.referenceNumber ? ` · ${b.referenceNumber}` : ""}</span></span>
                <span className="text-right"><span className="text-th-ink">{formatCurrency(b.amount)}</span>{setupFeeOn(account.plan, b) && <span className="block text-xs text-th-muted">includes {formatCurrency(setupFeeOn(account.plan, b)!.setupFee)} setup</span>}<span className="block text-xs capitalize text-th-muted">{b.status}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
