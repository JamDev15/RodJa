"use client";

// Guided tour panel. Floats over the app (it never blocks the page) and opens
// the page each step talks about, so people see the real screen while they
// read how to use it. Finishing or skipping saves it for this login; Settings
// › Onboarding tour (or the restart links) shows it again.

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3, Bell, BellRing, Building2, Calculator, CalendarDays, Camera, CheckCheck, ChevronLeft, ChevronRight, ClipboardList,
  CreditCard, Droplets, FileSignature, FileText, Gauge, Globe, History, Home, Landmark, MessagesSquare, Minimize2, PartyPopper,
  Percent, QrCode, Receipt, Settings, Sparkles, UserPlus, Users, Wrench, X, type LucideIcon,
} from "lucide-react";
import type { Tour, TourIcon, TourKey } from "@/lib/onboarding/tours";

const ICONS: Record<TourIcon, LucideIcon> = {
  welcome: Sparkles, property: Building2, tenants: Users, qr: QrCode, payments: CreditCard, statements: FileText, reminders: BellRing,
  contracts: FileSignature, operations: ClipboardList, chat: MessagesSquare, listings: Globe, analytics: BarChart3, team: UserPlus,
  settings: Settings, calendar: CalendarDays, approve: CheckCheck, calculator: Calculator, bank: Landmark, bell: Bell, water: Droplets,
  commission: Percent, meter: Gauge, camera: Camera, wrench: Wrench, home: Home, receipt: Receipt, documents: FileText, history: History,
  done: PartyPopper,
};

/** Fired by the restart buttons so an open page shows the tour straight away. */
export const RESTART_EVENT = "tenanthub:onboarding-restart";

type Placement = "office" | "tenant" | "caretaker";

const PLACE: Record<Placement, string> = {
  // Beside the sidebar on desktop; above the bottom bar on phones. Left side so the chat assistant button stays reachable.
  office: "inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-3 sm:inset-x-auto sm:left-4 lg:left-[17rem] sm:w-[26rem]",
  // Above the tenant bottom navigation.
  tenant: "inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] mx-auto max-w-md",
  caretaker: "inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] mx-auto max-w-md",
};

async function save(tour: TourKey, action: "complete" | "restart") {
  try {
    await fetch("/api/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tour, action }) });
  } catch {
    // Offline: the tour simply shows again next time.
  }
}

export function OnboardingTour({ tours, placement = "office" }: { tours: Tour[]; placement?: Placement }) {
  const router = useRouter();
  const pathname = usePathname();
  const [finished, setFinished] = useState<Set<string>>(() => new Set());
  const [pos, setPos] = useState<{ key: TourKey | null; step: number }>({ key: tours[0]?.key ?? null, step: 0 });
  const [minimized, setMinimized] = useState(false);

  const visible = useMemo(() => tours.filter((t) => !finished.has(t.key)), [tours, finished]);
  const tour = visible.find((t) => t.key === pos.key) ?? visible[0];
  const stepIndex = tour && tour.key === pos.key ? Math.min(pos.step, tour.steps.length - 1) : 0;
  const step = tour?.steps[stepIndex];

  // Open the page this step explains.
  const target = step?.href;
  useEffect(() => {
    if (!target || minimized) return;
    if (pathname !== target) router.push(target);
    // Only when the step changes — not when the person browses elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour?.key, stepIndex, minimized]);

  // Restart buttons (Settings, Help, tenant home, caretaker header).
  useEffect(() => {
    function onRestart(e: Event) {
      const key = (e as CustomEvent<TourKey>).detail;
      setFinished((f) => {
        const n = new Set(f);
        n.delete(key);
        return n;
      });
      setPos({ key, step: 0 });
      setMinimized(false);
    }
    window.addEventListener(RESTART_EVENT, onRestart);
    return () => window.removeEventListener(RESTART_EVENT, onRestart);
  }, []);

  if (!tour || !step) return null;
  const L = tour.labels;
  const last = stepIndex === tour.steps.length - 1;
  const Icon = ICONS[step.icon] ?? Sparkles;

  function finish() {
    if (!tour) return;
    void save(tour.key, "complete");
    const rest = visible.filter((t) => t.key !== tour.key);
    setFinished((f) => new Set(f).add(tour.key));
    setPos({ key: rest[0]?.key ?? null, step: 0 });
  }
  const go = (d: number) => setPos({ key: tour.key, step: Math.max(0, Math.min(tour.steps.length - 1, stepIndex + d)) });

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        className={`fixed z-50 flex w-auto items-center gap-2 rounded-full bg-th-brand px-4 py-2.5 text-sm font-medium text-th-on-brand shadow-lg ${placement === "office" ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 lg:bottom-3 lg:left-[17rem]" : placement === "tenant" ? "bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-3" : "bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3"}`}
        aria-label={L.open}
      >
        <Sparkles className="h-4 w-4" /> {tour.title} · {stepIndex + 1}/{tour.steps.length}
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="onboarding-title"
      data-onboarding={tour.key}
      className={`fixed z-50 flex max-h-[min(34rem,55dvh)] flex-col overflow-hidden rounded-2xl border border-th-line bg-th-surface shadow-2xl ${PLACE[placement]}`}
    >
      <div className="h-1 w-full bg-th-raised" aria-hidden>
        <div className="h-full bg-th-brand transition-all" style={{ width: `${((stepIndex + 1) / tour.steps.length) * 100}%` }} />
      </div>
      <header className="flex items-start gap-3 px-4 pt-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-th-brand-soft text-th-brand">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-th-muted">{tour.title} · {L.step} {stepIndex + 1} {L.of} {tour.steps.length}</p>
          <h2 id="onboarding-title" className="text-base font-semibold leading-snug text-th-ink" aria-live="polite">{step.title}</h2>
        </div>
        <button type="button" onClick={() => setMinimized(true)} className="rounded-lg p-1.5 text-th-muted hover:bg-th-raised hover:text-th-ink" aria-label={L.minimize} title={L.minimize}>
          <Minimize2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={finish} className="rounded-lg p-1.5 text-th-muted hover:bg-th-raised hover:text-th-ink" aria-label={L.skip} title={L.skip}>
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
        <p className="text-th-ink">{step.intro}</p>
        {step.how.length > 0 && (
          <ol className="space-y-1.5">
            {step.how.map((h, i) => (
              <li key={i} className="flex gap-2 text-th-muted">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-th-raised text-xs font-semibold text-th-ink">{i + 1}</span>
                <span className="min-w-0">{h}</span>
              </li>
            ))}
          </ol>
        )}
        {step.tip && <p className="rounded-lg bg-th-brand-soft px-3 py-2 text-th-ink">{step.tip}</p>}
      </div>

      <footer className="flex items-center gap-2 border-t border-th-line px-4 py-3">
        <button type="button" onClick={finish} className="mr-auto rounded-lg px-2 py-2 text-sm text-th-muted hover:text-th-ink">
          {L.skip}
        </button>
        {stepIndex > 0 && (
          <button type="button" onClick={() => go(-1)} className="flex items-center gap-1 rounded-lg border border-th-line px-3 py-2 text-sm text-th-ink hover:bg-th-raised">
            <ChevronLeft className="h-4 w-4" /> {L.back}
          </button>
        )}
        <button
          type="button"
          onClick={() => (last ? finish() : go(1))}
          className="flex items-center gap-1 rounded-lg bg-th-brand px-4 py-2 text-sm font-medium text-th-on-brand hover:bg-th-brand-hover"
          autoFocus
        >
          {last ? L.done : L.next} {!last && <ChevronRight className="h-4 w-4" />}
        </button>
      </footer>
    </section>
  );
}
