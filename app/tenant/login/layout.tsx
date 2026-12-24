import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tenant portal sign in",
  description: "Tenants sign in to TenantHub with the phone number and PIN from their landlord to see bills, upload payment proof and get receipts.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/tenant/login" },
};

export default function TenantLoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
