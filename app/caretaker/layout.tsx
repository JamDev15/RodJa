import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SignOutButton } from "./sign-out";
import { OnboardingTour } from "@/components/onboarding/onboarding-tour";
import { RestartTourButton } from "@/components/onboarding/restart-tour-button";
import { pendingCaretakerTours, type TourUser } from "@/lib/onboarding/state";

export const metadata: Metadata = { title: "Caretaker", robots: { index: false, follow: false } };

export default async function CaretakerLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user as (TourUser & { name?: string }) | undefined;
  if (!user || !["CARETAKER", "LANDLORD", "STAFF"].includes(user.role ?? "")) redirect("/login");
  // The Bisaya tour is for the caretaker login only (owners/staff peeking here have their own).
  const isCaretaker = user.role === "CARETAKER";
  const tours = isCaretaker ? await pendingCaretakerTours(user) : [];
  return (
    <div className="min-h-screen bg-th-canvas">
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-th-line bg-th-surface px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <span className="min-w-0 truncate text-sm font-semibold text-th-ink">Caretaker · {user.name}</span>
        <span className="flex items-center gap-3">
          {isCaretaker && <RestartTourButton tour="caretaker" label="Giya" variant="link" />}
          <SignOutButton />
        </span>
      </header>
      <nav className="flex gap-1 border-b border-th-line bg-th-surface px-4 py-2 text-sm" aria-label="Caretaker">
        <Link href="/caretaker" className="rounded-lg px-3 py-1.5 text-th-muted hover:bg-th-raised hover:text-th-ink">Meter readings</Link>
        <Link href="/caretaker/work-orders" className="rounded-lg px-3 py-1.5 text-th-muted hover:bg-th-raised hover:text-th-ink">Work orders</Link>
      </nav>
      <main className="mx-auto max-w-lg px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-6">{children}</main>
      {isCaretaker && <OnboardingTour tours={tours} placement="caretaker" />}
    </div>
  );
}
