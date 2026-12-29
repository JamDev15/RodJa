export interface BillItem { kind: string; label: string; amount: number; waiting: boolean }
export interface Bill { ledgerId: string; month: string; items: BillItem[]; paid: { label: string; amount: number }[]; total: number; dueDate: string | null; invoiceUrl: string | null }
export interface Method { id: string; type: string; label: string; bankName: string | null; accountName: string; accountNumber: string; qrFileId: string | null; instructions: string | null }
export interface PaymentInfo {
  rentAmount: number;
  state: "owed" | "waiting" | "upcoming" | "paid";
  canSubmit: boolean;
  bills: Bill[];
  methods: Method[];
  recent: { id: string; month: string; amount: number; status: string; method: string | null; createdAt: string; rejectedReason: string | null }[];
}

/** /api/tenant/pay takes gcash, maya, bank or cash. */
export function payMethodFor(type: string): "gcash" | "maya" | "bank" | "cash" {
  const t = type.toLowerCase();
  if (t === "gcash" || t === "maya" || t === "cash") return t;
  return "bank";
}
