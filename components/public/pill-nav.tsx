"use client";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PillItem {
  key: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
  /** Red number on the icon. */
  count?: number;
  countLabel?: string;
  /** Red dot, for "something new in here". */
  dot?: boolean;
  /** A page to open… */
  href?: string;
  /** …or something to do (Menu, More). */
  onClick?: () => void;
  expanded?: boolean;
  controls?: string;
}

/**
 * The floating oval bar at the bottom on phones, shared by the landlord,
 * tenant, caretaker and admin screens. The page you're on sits in a filled
 * pill. Words stay under the icons so nobody has to guess what one means.
 * Pages using it leave room below: bottom padding of about 6.5rem.
 */
export function PillNav({ items, label, className }: { items: PillItem[]; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={cn("pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 px-3", className)}>
      <div className="pointer-events-auto mx-auto flex max-w-md gap-0.5 rounded-full border border-th-line bg-th-surface p-1.5 th-shadow">
        {items.map((i) => {
          const Icon = i.icon;
          const cls = cn(
            "flex h-[3.25rem] min-w-0 flex-auto flex-col items-center justify-center gap-0.5 rounded-full px-1.5 text-[10px] leading-tight transition-colors min-[360px]:text-[11px]",
            i.active ? "bg-th-brand-soft font-semibold text-th-brand" : "text-th-muted hover:text-th-ink",
          );
          const body = (
            <>
              <span className="relative">
                <Icon className="h-[22px] w-[22px]" strokeWidth={i.active ? 2.4 : 2} aria-hidden />
                {i.count ? (
                  <span className="absolute -right-3 -top-1.5 min-w-[18px] rounded-full bg-th-danger px-1 text-center text-[11px] font-semibold leading-[18px] text-white dark:text-th-on-brand" aria-label={`${i.count} ${i.countLabel ?? "unread"}`}>
                    {i.count > 99 ? "99+" : i.count}
                  </span>
                ) : i.dot ? <span className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-th-danger" aria-hidden /> : null}
              </span>
              <span className="whitespace-nowrap">{i.label}</span>
            </>
          );
          return i.href ? (
            <Link key={i.key} href={i.href} aria-current={i.active ? "page" : undefined} className={cls}>{body}</Link>
          ) : (
            <button key={i.key} type="button" onClick={i.onClick} aria-expanded={i.expanded} aria-controls={i.controls} className={cls}>{body}</button>
          );
        })}
      </div>
    </nav>
  );
}
