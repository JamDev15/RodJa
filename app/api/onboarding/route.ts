import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { completeTour, restartTour, subjectFor, tourKeysFor, type TourUser } from "@/lib/onboarding/state";
import type { TourKey } from "@/lib/onboarding/tours";

/**
 * Onboarding tours for whoever is signed in (owner, staff, caretaker, tenant).
 * body: { tour, action: "complete" | "restart" }. "complete" is also used when
 * the tour is skipped; "restart" shows it again on the next page load.
 */
export async function POST(req: Request) {
  const session = await auth();
  const u = session?.user as TourUser | undefined;
  const subject = subjectFor(u);
  if (!subject || !u?.accountId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { tour?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const account = await prisma.account.findUnique({ where: { id: u.accountId }, select: { advancedBilling: true } });
  const allowed = tourKeysFor(u.role, !!account?.advancedBilling);
  const tour = String(body.tour ?? "") as TourKey;
  if (!allowed.includes(tour)) return NextResponse.json({ error: "That tour isn't available for this login" }, { status: 400 });

  if (body.action === "complete") await completeTour(subject, u.accountId, tour);
  else if (body.action === "restart") await restartTour(subject, tour);
  else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  return NextResponse.json({ ok: true });
}
