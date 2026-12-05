import { parsePesos } from "./money";

export function readingThousandths(input: string) {
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 1000 + Number((match[2] ?? "").padEnd(3, "0"));
}

export function waterUsage(previous: string, current: string) {
  const start = readingThousandths(previous);
  const end = readingThousandths(current);
  return start == null || end == null ? null : end - start;
}

export function waterRate(input: string) {
  const rate = parsePesos(input);
  return rate != null && rate <= 2_147_483_647 ? rate : null;
}

export function waterCharge(usageThousandths: number, rateCentavos: number) {
  // Round half up in centavos without multiplying fractional pesos.
  const amount = (BigInt(usageThousandths) * BigInt(rateCentavos) + BigInt(500)) / BigInt(1000);
  return amount <= BigInt(2_147_483_647) ? Number(amount) : null;
}
