import Link from "next/link";
import { Building2, KeyRound } from "lucide-react";

export type SignInAs = "landlord" | "tenant";

const TABS = [
  { as: "landlord", label: "Landlord", href: "/login", icon: Building2 },
  { as: "tenant", label: "Tenant", href: "/tenant/login", icon: KeyRound },
] as const;

/** Who is signing in. Plain links, so every choice has its own address and works without scripts. */
export function SignInTabs({ current }: { current: SignInAs }) {
  return (
    <nav aria-label="Sign in as" className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-th-line bg-th-tint p-1">
      {TABS.map(({ as, label, href, icon: Icon }) => (
        <Link
          key={as}
          href={href}
          replace
          scroll={false}
          aria-current={as === current ? "page" : undefined}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-[14px] font-medium transition-colors ${as === current ? "bg-th-brand text-th-on-brand" : "text-th-muted hover:bg-th-raised hover:text-th-ink"}`}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden />{label}
        </Link>
      ))}
    </nav>
  );
}
