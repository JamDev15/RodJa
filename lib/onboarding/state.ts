import { prisma } from "@/lib/prisma";
import { disabledFeatures } from "@/lib/features";
import { advancedBillingTour, caretakerTour, ownerTour, tenantTour, type Tour, type TourKey } from "./tours";

/** The signed-in person, as far as tours are concerned. */
export interface TourUser {
  id?: string;
  role?: string;
  accountId?: string;
  tenantId?: string;
  occupantId?: string;
}

/** One key per person: owner, staff, caretaker, tenant or household member. */
export function subjectFor(u: TourUser | undefined | null): string | null {
  if (!u?.role || !u.accountId) return null;
  if (u.role === "LANDLORD" && u.id) return `L:${u.id}`;
  if (u.role === "STAFF" && u.id) return `S:${u.id}`;
  if (u.role === "CARETAKER" && u.id) return `C:${u.id}`;
  if (u.role === "TENANT") return u.occupantId ? `O:${u.occupantId}` : u.tenantId ? `T:${u.tenantId}` : null;
  return null;
}

/** Tours this person can take, in the order they're offered. */
export function tourKeysFor(role: string | undefined, advancedBilling: boolean): TourKey[] {
  if (role === "LANDLORD" || role === "STAFF") return advancedBilling ? ["owner", "advanced-billing"] : ["owner"];
  if (role === "CARETAKER") return ["caretaker"];
  if (role === "TENANT") return ["tenant"];
  return [];
}

export async function finishedTours(subject: string): Promise<Set<string>> {
  const rows = await prisma.onboardingProgress.findMany({ where: { subject, completedAt: { not: null } }, select: { tour: true } });
  return new Set(rows.map((r) => r.tour));
}

export async function completeTour(subject: string, accountId: string, tour: TourKey) {
  await prisma.onboardingProgress.upsert({
    where: { subject_tour: { subject, tour } },
    create: { subject, accountId, tour, completedAt: new Date() },
    update: { completedAt: new Date() },
  });
}

/** Show the tour again next time the page loads. */
export async function restartTour(subject: string, tour: TourKey) {
  await prisma.onboardingProgress.deleteMany({ where: { subject, tour } });
}

/** Owner/staff tours still to show (empty once all are finished or skipped). */
export async function pendingOfficeTours(u: TourUser): Promise<Tour[]> {
  const subject = subjectFor(u);
  if (!subject || !u.accountId || (u.role !== "LANDLORD" && u.role !== "STAFF")) return [];
  const [account, off, done] = await Promise.all([
    prisma.account.findUnique({ where: { id: u.accountId }, select: { advancedBilling: true } }),
    disabledFeatures(u.accountId),
    finishedTours(subject),
  ]);
  const role = u.role;
  const tours: Tour[] = [];
  if (!done.has("owner")) tours.push(ownerTour({ role, off, advancedBilling: !!account?.advancedBilling }));
  if (account?.advancedBilling && !off.has("statement-billing") && !off.has("collections") && !done.has("advanced-billing")) tours.push(advancedBillingTour({ role }));
  return tours;
}

export async function pendingCaretakerTours(u: TourUser): Promise<Tour[]> {
  const subject = subjectFor(u);
  if (!subject || u.role !== "CARETAKER") return [];
  return (await finishedTours(subject)).has("caretaker") ? [] : [caretakerTour()];
}

export async function pendingTenantTours(u: TourUser, ctx: { billingEnabled: boolean; chatEnabled: boolean }): Promise<Tour[]> {
  const subject = subjectFor(u);
  if (!subject || u.role !== "TENANT") return [];
  return (await finishedTours(subject)).has("tenant") ? [] : [tenantTour(ctx)];
}
