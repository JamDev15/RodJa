"use client";
import { useSyncExternalStore } from "react";
import { X } from "lucide-react";

const KEY = "th-menu-note-2026-12";
const EVENT = "tenanthub:menu-note";
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
const dismissed = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

/** One-time note for people who knew the old menu. */
export function MenuMovedNote({ operations }: { operations: boolean }) {
  // Hidden until the browser says it wasn't dismissed, so it never flashes.
  const hide = useSyncExternalStore(subscribe, dismissed, () => true);
  if (hide) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-th-line bg-th-surface p-4 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-th-ink">Your menu is now shorter</p>
        <p className="mt-1 text-th-muted">
          Payments and Who hasn&apos;t paid are under Collection. Water, electric and expenses are under Utilities.
          {operations && <> Move-ins, contracts and repairs are under Maintenance.</>}{" "}
          Messages and group chats (before: Channels) are under Communicate.
          Automations is now called Reminders. Your records haven&apos;t changed.
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
          try {
            localStorage.setItem(KEY, "1");
          } catch {}
          window.dispatchEvent(new Event(EVENT));
        }}
        className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-th-muted hover:bg-th-raised hover:text-th-ink"
        aria-label="Close this note"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
