const LABELS: Record<string, string> = { apartment: "Apartment", boarding_house: "Boarding house", bedspace: "Bedspace", stall: "Commercial stall", house: "House" };

/** "boarding_house" → "Boarding house", for anything shown to people. */
export function propertyTypeLabel(type: string | null | undefined): string {
  if (!type) return "Rental";
  const words = type.replace(/_/g, " ").trim();
  return LABELS[type] ?? words.charAt(0).toUpperCase() + words.slice(1);
}
