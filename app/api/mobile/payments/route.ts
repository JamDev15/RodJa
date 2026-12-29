import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentAccountId } from "@/lib/owner-auth";
import { paymentLines } from "@/lib/payment-bills";

/**
 * Payments for the Android app. ?status=submitted (default) = proofs waiting
 * for review; ?status=all = the latest 100; ?id=… = that one payment. Approve or reject with
 * PATCH /api/payments/[id], the same as the website.
 */
export async function GET(req: Request) {
  const accountId = await currentAccountId();
  if (!accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const params = new URL(req.url).searchParams;
  const id = params.get("id");
  const status = params.get("status") ?? "submitted";
  const rows = await prisma.payment.findMany({
    where: { tenant: { unit: { property: { accountId } } }, ...(id ? { id } : status === "all" ? {} : { status: "submitted" }) },
    include: { tenant: { select: { id: true, name: true, phone: true, unit: { select: { unitNumber: true, property: { select: { name: true } } } } } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json(
    rows.map((p) => ({
      id: p.id,
      amount: p.amount,
      lines: paymentLines(p),
      month: p.month,
      status: p.status,
      method: p.method,
      notes: p.notes,
      proofUrl: p.proofUrl,
      rejectedReason: p.rejectedReason,
      createdAt: p.createdAt,
      paidDate: p.paidDate,
      tenant: { id: p.tenant.id, name: p.tenant.name, phone: p.tenant.phone, room: p.tenant.unit.unitNumber, property: p.tenant.unit.property.name },
    })),
  );
}
