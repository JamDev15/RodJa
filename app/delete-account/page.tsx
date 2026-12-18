import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, SUPPORT_EMAIL } from "@/components/public/legal-page";

export const metadata: Metadata = {
  title: "Delete your account",
  description: "How to delete a TenantHub landlord or tenant account and what happens to the data.",
  alternates: { canonical: "/delete-account" },
};

export default function DeleteAccountPage() {
  return (
    <LegalPage title="Delete your TenantHub account" updated="December 19, 2026">
      <p>This page explains how to delete a TenantHub account and its data. It applies to the website and the TenantHub Android app.</p>

      <h2>Landlords (property owners)</h2>
      <p>
        Email <a href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20TenantHub%20account`}>{SUPPORT_EMAIL}</a> from the email address you sign in
        with and ask us to delete your account. We confirm the request with you and delete the account within 30 days.
      </p>
      <p>Deleted: your account, properties, units, tenants and their records, payments, statements, documents, photos, messages and settings.</p>
      <p>Kept: your subscription payment records, for as long as tax and accounting rules require.</p>
      <p>You can download your reports first from <strong>Analytics</strong> (Excel and CSV).</p>

      <h2>Tenants and household members</h2>
      <p>
        Your records are kept by your landlord. Ask your landlord to delete you: they can delete a tenant and then delete them permanently from
        <strong> Tenants › Deleted</strong>, which removes the tenant&apos;s login, payments, bills, documents and messages.
      </p>
      <p>
        Kept: a final statement of account in the landlord&apos;s account (a PDF and an Excel file with the tenant&apos;s contact details, dates, bills,
        payments and other records at that time), for the landlord&apos;s own records. The landlord can delete it too, or you can ask us at the address below.
      </p>
      <p>
        If you can&apos;t reach your landlord, email <a href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20tenant%20account`}>{SUPPORT_EMAIL}</a>{" "}
        with your name, phone number and property. We will pass the request to the landlord and, where appropriate, delete the data within 30 days.
      </p>

      <h2>Only some data</h2>
      <p>
        You can also ask us to delete specific information (for example an ID copy or a photo) without closing the account, at the same
        address. See our <Link href="/privacy">Privacy Policy</Link> for more.
      </p>
    </LegalPage>
  );
}
