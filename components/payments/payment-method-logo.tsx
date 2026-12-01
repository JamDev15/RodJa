import { Building2, Smartphone, Wallet } from "lucide-react";

/** Small coloured badge for a payment method. */
export function MethodBadge({ type, label }: { type: string; label: string }) {
  const style =
    type === "GCASH" ? "bg-[#007dfe] text-white" : type === "MAYA" ? "bg-[#00b14f] text-white" : type === "BANK" ? "bg-th-brand text-th-on-brand" : "bg-th-raised text-th-ink";
  const Icon = type === "BANK" ? Building2 : type === "OTHER" ? Wallet : Smartphone;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${style}`}>
      <Icon className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}
