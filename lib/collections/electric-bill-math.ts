import { parsePesos } from "./money";
import { readingThousandths } from "./water-billing-math";

export const MAX_ELECTRIC_BILL_CENTAVOS = 2_147_483_647;

export function electricBillInputs(amount: string, kwh: string) {
  const billCentavos = parsePesos(amount);
  const billThousandths = readingThousandths(kwh.replace(/[,\s]/g, ""));
  if (!billCentavos || billCentavos > MAX_ELECTRIC_BILL_CENTAVOS || !billThousandths) return null;

  // Centavos to pesos, thousandths of kWh to kWh, and four rate decimals.
  const denominator = BigInt(billThousandths);
  const rate = Number((BigInt(billCentavos) * BigInt(100000) + denominator / BigInt(2)) / denominator);
  if (rate >= 1_000_000_000_000) return null;
  return { billCentavos, billThousandths, rate };
}

export function electricBillRoomCentavos(usageThousandths: number, rate: number) {
  const amount = (BigInt(usageThousandths) * BigInt(rate) + BigInt(50000)) / BigInt(100000);
  return amount <= BigInt(MAX_ELECTRIC_BILL_CENTAVOS) ? Number(amount) : null;
}

/** A typed rate in pesos per kWh, up to 4 decimals → ten-thousandths of a peso. */
export function electricRate(input: string) {
  const match = /^(\d{1,6})(?:\.(\d{1,4}))?$/.exec(input.replace(/[₱,\s]/g, ""));
  if (!match) return null;
  const rate = Number(match[1]) * 10000 + Number((match[2] ?? "").padEnd(4, "0"));
  return rate > 0 ? rate : null;
}
