import Link from "next/link";
import { cn } from "@/lib/utils";
import { opsTabs } from "@/lib/nav";
import { STATUS_LABEL, type MaintenanceStatus } from "@/lib/operations/maintenance-status";

export function OpsNav({ propertyId, active }: { propertyId: string; active: string }) {
  const tabs = opsTabs(active);
  if (tabs.length < 2) return null;
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1" aria-label="Pages in this section">
      {tabs.map(({ key, label, path }) => (
        <Link key={key} href={`${path}?propertyId=${propertyId}`} aria-current={active === key ? "page" : undefined} className={cn("flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm sm:min-h-9", active === key ? "bg-th-brand text-th-on-brand" : "text-th-muted hover:bg-th-raised hover:text-th-ink")}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

const STATUS_TONE: Record<MaintenanceStatus, string> = {
  SUBMITTED: "bg-th-due-soft text-th-due",
  ASSIGNED: "bg-th-brand-soft text-th-accent",
  IN_PROGRESS: "bg-th-brand-soft text-th-accent",
  WAITING: "bg-th-raised text-th-muted",
  COMPLETED: "bg-th-paid-soft text-th-paid",
  CLOSED: "bg-th-raised text-th-muted",
};

export function StatusPill({ status }: { status: MaintenanceStatus }) {
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>;
}

export function PriorityPill({ priority }: { priority: string }) {
  const tone = priority === "urgent" ? "bg-th-danger-soft text-th-danger" : priority === "high" ? "bg-th-due-soft text-th-due" : "bg-th-raised text-th-muted";
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium capitalize", tone)}>{priority}</span>;
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border border-th-line bg-th-surface p-4", className)}>{children}</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-th-line p-4 text-sm text-th-muted">{children}</p>;
}

export function Photos({ ids }: { ids: string[] }) {
  if (!ids.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {ids.map((id) => (
        <a key={id} href={`/api/files/${id}`} target="_blank" rel="noopener noreferrer" className="block h-20 w-20 overflow-hidden rounded-lg border border-th-line bg-th-raised">
          {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked file route */}
          <img src={`/api/files/${id}`} alt="Attached photo" className="h-full w-full object-cover" loading="lazy" />
        </a>
      ))}
    </div>
  );
}

export function when(iso: string) {
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(new Date(iso));
}
