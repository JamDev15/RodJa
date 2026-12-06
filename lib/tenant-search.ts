// Search used by the Tenants and Payments lists: "room 1", "unit 3",
// "Rodja 1", a name or part of one, or a phone number. Every word has to
// match something; a number matches a room exactly (so "1" isn't "10").

const FILLER = new Set(["room", "rm", "unit", "no", "no.", "#", "rooms"]);

export interface SearchableTenant {
  name: string;
  phone?: string | null;
  unitNumber: string;
  propertyName: string;
}

export function searchWords(q: string | null | undefined): string[] {
  return (q ?? "")
    .toLowerCase()
    .replace(/#/g, " ")
    .split(/[\s,]+/)
    .map((w) => w.replace(/^(room|rm|unit)(?=\d)/, "")) // "room1" → "1"
    .filter((w) => w && !FILLER.has(w));
}

export function matchesTenant(words: string[], t: SearchableTenant): boolean {
  if (words.length === 0) return true;
  const name = t.name.toLowerCase();
  const property = t.propertyName.toLowerCase();
  const unit = t.unitNumber.toLowerCase().replace(/^(room|rm|unit)\s*/, "");
  const phone = (t.phone ?? "").replace(/\D/g, "");
  return words.every((w) => {
    if (/^\d+$/.test(w)) return unit === w || unit.replace(/^0+/, "") === w.replace(/^0+/, "") || (w.length >= 4 && phone.includes(w));
    return name.includes(w) || property.includes(w) || unit === w;
  });
}
