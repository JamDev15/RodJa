"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import type { TourKey } from "@/lib/onboarding/tours";
import { RESTART_EVENT } from "./onboarding-tour";

/** Shows a tour again: clears "finished" for this login and opens it now. */
export function RestartTourButton({ tour, label, variant = "button" }: { tour: TourKey; label: string; variant?: "button" | "link" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function restart() {
    setBusy(true);
    try {
      await fetch("/api/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tour, action: "restart" }) });
      window.dispatchEvent(new CustomEvent(RESTART_EVENT, { detail: tour }));
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  if (variant === "link") {
    return (
      <button type="button" onClick={restart} disabled={busy} className="inline-flex items-center gap-1.5 text-sm font-medium text-th-accent hover:underline disabled:opacity-60">
        <RotateCcw className="h-4 w-4" /> {label}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={restart}
      disabled={busy}
      className="inline-flex items-center gap-2 rounded-lg border border-th-line bg-th-surface px-4 py-2 text-sm font-medium text-th-ink hover:bg-th-raised disabled:opacity-60"
    >
      <RotateCcw className="h-4 w-4" /> {label}
    </button>
  );
}
