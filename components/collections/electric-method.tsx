"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/hooks/use-toast";
import { ELECTRIC_PROVIDERS, OTHER_PROVIDER, isListedProvider, type ElectricMethod } from "@/lib/collections/electric-providers";

const selectClass = "h-10 w-full rounded-lg border border-th-line bg-th-surface px-3 text-sm text-th-ink focus:outline-none focus:ring-2 focus:ring-th-brand";

/**
 * Electricity setup for a property, as two dropdowns:
 *  - the provider (VECO, DANECO, NORDECO… or any other typed in);
 *  - who pays: collect from tenants (owner pays the main bill, split by each
 *    room's reading) or tenants pay their own bill and upload the receipt.
 * Saved to the property's billing profile.
 */
export function ElectricMethodPicker({ propertyId, provider, method, perRoom = false }: { propertyId: string; provider: string; method: ElectricMethod; perRoom?: boolean }) {
  const router = useRouter();
  const listed = isListedProvider(provider);
  const [choice, setChoice] = useState(listed ? ELECTRIC_PROVIDERS.find((p) => p.name.toLowerCase() === provider.toLowerCase())!.name : OTHER_PROVIDER);
  const [custom, setCustom] = useState(listed ? "" : provider);
  const [busy, setBusy] = useState(false);

  async function save(body: { electricProvider?: string; vecoEnabled?: boolean }, message: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/collections/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Couldn't save");
      toast({ title: message, variant: "success" });
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Couldn't save", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  function pickProvider(value: string) {
    setChoice(value);
    if (value !== OTHER_PROVIDER) save({ electricProvider: value }, `Provider set to ${value}`);
  }

  const name = choice === OTHER_PROVIDER ? custom.trim() || "your provider" : choice;

  return (
    <div className="grid grid-cols-1 gap-4 rounded-xl border border-th-line bg-th-surface p-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <label htmlFor="electric-provider" className="text-sm font-medium text-th-ink">Electricity provider</label>
        <select id="electric-provider" className={selectClass} value={choice} disabled={busy} onChange={(e) => pickProvider(e.target.value)}>
          {ELECTRIC_PROVIDERS.map((p) => (
            <option key={p.name} value={p.name}>{p.name} — {p.full}</option>
          ))}
          <option value={OTHER_PROVIDER}>Other (type the name)</option>
        </select>
        {choice === OTHER_PROVIDER && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom.trim()) save({ electricProvider: custom.trim() }, `Provider set to ${custom.trim()}`);
            }}
          >
            <input
              aria-label="Provider name"
              className={selectClass}
              value={custom}
              maxLength={40}
              placeholder="e.g. BOHECO, ZAMCELCO"
              onChange={(e) => setCustom(e.target.value)}
            />
            <button type="submit" disabled={busy || !custom.trim()} className="shrink-0 rounded-lg bg-th-brand px-4 text-sm font-medium text-th-on-brand disabled:opacity-50">
              Save
            </button>
          </form>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="electric-method" className="text-sm font-medium text-th-ink">Who pays the electric bill?</label>
        <select
          id="electric-method"
          className={selectClass}
          value={method}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.value as ElectricMethod;
            save({ vecoEnabled: next === "OWN_BILL" }, next === "OWN_BILL" ? `Tenants pay their own ${name} bill` : "You collect electricity from tenants");
          }}
        >
          <option value="COLLECT">I collect from tenants ({perRoom ? "each room's reading × rate" : "split the main bill by reading"})</option>
          <option value="OWN_BILL">Tenants pay their own {name} bill</option>
        </select>
        <p className="text-xs text-th-muted">
          {method === "COLLECT"
            ? perRoom
              ? `You pay ${name}. Enter each room's readings and rate; each room pays its consumption × rate.`
              : `You pay ${name}. Enter the bill and kWh, then each room's old and new reading; each room pays its share.`
            : `Each room has its own ${name} account. Tenants pay it themselves and upload the receipt in the tenant portal.`}
        </p>
      </div>
    </div>
  );
}
