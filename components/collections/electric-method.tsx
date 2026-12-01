"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Receipt, Split } from "lucide-react";
import { toast } from "@/hooks/use-toast";

/**
 * How electricity is paid at a property:
 *  - SPLIT: the owner pays the main bill and splits it by each room's sub-meter.
 *  - DIRECT: each tenant has their own provider account, pays it directly and
 *    uploads the receipt (the "<provider> receipts" tab), like Dawson.
 * Saved as the property's receipt-tracking setting.
 */
export function ElectricMethodPicker({ propertyId, provider, method }: { propertyId: string; provider: string; method: "SPLIT" | "DIRECT" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function choose(next: "SPLIT" | "DIRECT") {
    if (next === method || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/collections/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, vecoEnabled: next === "DIRECT" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      toast({ title: next === "DIRECT" ? `Tenants pay ${provider} directly` : "Split the main bill by sub-meter", variant: "success" });
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't save", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  const card = (key: "SPLIT" | "DIRECT", Icon: typeof Split, title: string, text: string) => (
    <button
      type="button"
      onClick={() => choose(key)}
      disabled={busy}
      aria-pressed={method === key}
      className={`flex flex-1 items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
        method === key ? "border-th-brand bg-th-brand-soft" : "border-th-line bg-th-surface hover:bg-th-raised"
      }`}
    >
      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${method === key ? "border-th-brand" : "border-th-line"}`}>
        {method === key && <span className="h-2.5 w-2.5 rounded-full bg-th-brand" />}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 font-medium text-th-ink"><Icon className="h-4 w-4 text-th-muted" />{title}</span>
        <span className="mt-0.5 block text-sm text-th-muted">{text}</span>
      </span>
    </button>
  );

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-th-ink">How is electricity paid at this property?</legend>
      <div className="flex flex-col gap-3 sm:flex-row">
        {card("SPLIT", Split, "I pay the main bill, split by sub-meter", `You pay ${provider}. Enter the bill and kWh, then each room's old and new reading; each room pays its share.`)}
        {card("DIRECT", Receipt, `Each tenant pays ${provider} directly`, `Every room has its own ${provider} account. Tenants pay ${provider} and upload their receipt as proof (like Dawson).`)}
      </div>
    </fieldset>
  );
}
