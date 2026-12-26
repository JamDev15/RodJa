import { matchesTenant, searchWords } from "./tenant-search";

type QueryValue = string | string[] | undefined;
export type CollectionView = "all" | "late" | "pending";

export function collectionFilters(params: { q?: QueryValue; propertyId?: QueryValue; status?: QueryValue }) {
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const propertyId = typeof params.propertyId === "string" ? params.propertyId : "";
  const view: CollectionView = params.status === "late" || params.status === "pending" ? params.status : "all";
  return { q, propertyId, view };
}

export function collectionsHref(view: CollectionView, q: string, propertyId: string) {
  const params = new URLSearchParams();
  if (view !== "all") params.set("status", view);
  if (q) params.set("q", q);
  if (propertyId) params.set("propertyId", propertyId);
  const query = params.toString();
  return "/dashboard/unpaid" + (query ? "?" + query : "");
}

type CollectionTenant = {
  id: string; name: string; phone?: string | null;
  unit: { unitNumber: string; property: { id: string; name: string } };
};

export function matchingCollectionTenants(tenants: CollectionTenant[], q: string, propertyId: string): Set<string> {
  const words = searchWords(q);
  return new Set(tenants.filter((t) =>
    (!propertyId || t.unit.property.id === propertyId) &&
    matchesTenant(words, { name: t.name, phone: t.phone, unitNumber: t.unit.unitNumber, propertyName: t.unit.property.name })
  ).map((t) => t.id));
}
