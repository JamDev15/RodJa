"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { HIDE_IN_APP } from "@/lib/android-app";

export function MobileMenu({ links }: { links: { href: string; label: string; hideInApp?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="site-menu" aria-label={open ? "Close menu" : "Open menu"} className="flex h-10 w-10 items-center justify-center rounded-full text-th-ink hover:bg-th-raised">
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
      {open && (
        <nav id="site-menu" aria-label="Main" className="absolute inset-x-0 top-full border-b border-th-line bg-th-page px-4 pb-5 pt-2 shadow-lg sm:px-6">
          {[...links, { href: "/login", label: "Sign in", hideInApp: false }].map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} aria-current={pathname === l.href ? "page" : undefined} className={`block border-b border-th-line py-3.5 text-[16px] font-medium text-th-ink last:border-0 ${l.hideInApp ? HIDE_IN_APP : ""}`}>
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
