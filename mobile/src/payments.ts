export interface PaymentRow {
  id: string;
  amount: number;
  lines: { kind: string; label: string; amount: number }[];
  month: string;
  status: string;
  method: string | null;
  notes: string | null;
  proofUrl: string | null;
  rejectedReason: string | null;
  createdAt: string;
  paidDate: string | null;
  tenant: { id: string; name: string; phone: string; room: string; property: string };
}
