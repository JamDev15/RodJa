"use client";
import { ArrowLeft } from "lucide-react";
import { useSmartBack } from "@/components/smart-back";

/**
 * The in-page back arrow. On phones the top bar already has one, so this
 * shows from tablet width up (unless `always`). It returns to the page you
 * came from, or to `href` when the page was opened directly.
 */
export function BackLink({ href, label = "Back", always = false }: { href: string; label?: string; always?: boolean }) {
  const goBack = useSmartBack(href, { fallback: href });
  return (
    <button
      type="button"
      onClick={goBack}
      aria-label={label}
      title={label}
      className={`${always ? "inline-flex" : "hidden lg:inline-flex"} shrink-0 items-center justify-center rounded-lg p-1.5 text-th-muted transition-colors hover:bg-th-raised hover:text-th-ink`}
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
  );
}
