"use client";
import { useSyncExternalStore } from "react";
import { AArrowUp } from "lucide-react";

const EVENT = "tenanthub:text-size";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
const isLarge = () => document.documentElement.dataset.thText === "large";

function setLarge(on: boolean) {
  if (on) document.documentElement.dataset.thText = "large";
  else delete document.documentElement.dataset.thText;
  try {
    localStorage.setItem("th-text", on ? "large" : "normal");
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

/** Makes everything in the app bigger, and remembers it on this device. */
export function TextSizeToggle({ className = "", label = false }: { className?: string; label?: boolean }) {
  const large = useSyncExternalStore(subscribe, isLarge, () => false);
  return (
    <button
      type="button"
      onClick={() => setLarge(!large)}
      aria-pressed={large}
      aria-label="Larger text"
      title={large ? "Back to normal text" : "Larger text"}
      className={
        label
          ? `inline-flex min-h-11 items-center gap-2 rounded-lg border border-th-line px-4 text-sm font-medium text-th-ink hover:bg-th-raised ${className}`
          : `inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-th-raised hover:text-th-ink ${large ? "bg-th-brand-soft text-th-brand" : "text-th-muted"} ${className}`
      }
    >
      <AArrowUp className="h-[18px] w-[18px]" aria-hidden />
      {label && (large ? "Use normal text" : "Use larger text")}
    </button>
  );
}
