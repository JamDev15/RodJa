import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentAccountId } from "@/lib/owner-auth";
import { outstandingForAccount } from "@/lib/outstanding";
import { manilaMonth, moneyReceived, monthStart } from "@/lib/money-received";
import { shiftMonthKey } from "@/lib/due-dates";
import { officeUnreadCount } from "@/lib/operations/messages";
import { OPEN_RAW } from "@/lib/operations/maintenance-status";

/** Home screen of the Android app for owners and staff. */
export async function GET() {
  const accountId = await currentAccountId();
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
  const thisMonth = manilaMonth(now);
  const [account, outstanding, received, waiting, unread, openRepairs] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId }, select: { name: true, ownerName: true } }),
    outstandingForAccount(accountId, now),
    moneyReceived(accountId, monthStart(thisMonth), monthStart(shiftMonthKey(thisMonth, 1))),
    prisma.payment.count({ where: { status: "submitted", tenant: { unit: { property: { accountId } } } } }),
    officeUnreadCount(accountId),
    prisma.maintenanceRequest.count({ where: { accountId, status: { in: [...OPEN_RAW] } } }),
  ]);
  const paid = received.filter((r) => r.total > 0.004);
  const late = outstanding.rows.filter((r) => r.status === "late");

  return NextResponse.json({
    accountName: account?.name ?? null,
    ownerName: account?.ownerName ?? null,
    month: outstanding.currentMonth,
    activeTenants: outstanding.tenants.length,
    collected: { total: paid.reduce((s, r) => s + r.total, 0), count: paid.length },
    outstanding: { total: outstanding.rows.reduce((s, r) => s + r.amount, 0), count: outstanding.rows.length },
    overdue: { total: late.reduce((s, r) => s + r.amount, 0), count: late.length },
    waitingApproval: waiting,
    unreadMessages: unread,
    openRepairs,
    rows: outstanding.rows.slice(0, 100),
  });
}
