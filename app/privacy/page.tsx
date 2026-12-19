import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, SUPPORT_EMAIL } from "@/components/public/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How TenantHub collects, uses and protects landlord and tenant information.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 19, 2026">
      <p>
        TenantHub (&quot;we&quot;) is a rental management app for landlords in the Philippines and their tenants. This policy explains what
        information the app handles, why, and the choices you have. It covers the website at tenant-hub.app and the TenantHub Android app,
        which opens the same service.
      </p>

      <h2>Who is responsible</h2>
      <p>
        <strong>Landlords</strong>{" "}(property owners and their staff) decide what tenant information to put into TenantHub and use it to run
        their rentals. For that information, the landlord is the personal information controller and TenantHub processes it on the landlord&apos;s
        behalf. TenantHub is responsible for the landlord&apos;s own account information. Contact:{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>

      <h2>Information we handle</h2>
      <ul>
        <li><strong>Landlord accounts:</strong> name, email, phone, business name, payment details shown to tenants (for example GCash, Maya or bank account details and QR codes), and subscription billing records.</li>
        <li><strong>Tenants and household members:</strong> name, phone, email, unit, move-in and move-out dates, rent and bill amounts, payments and receipts, payment screenshots, signed leases and documents, repair requests and photos, messages with the landlord, and, where the landlord collects them, ID copies.</li>
        <li><strong>Staff and caretakers:</strong> name, email and what they record (for example meter readings and repair updates).</li>
        <li><strong>Technical data:</strong> sign-in sessions, device notification subscriptions you allow, and server logs needed to keep the service secure and working.</li>
      </ul>
      <p>We do not sell personal information and we do not use it for advertising.</p>

      <h2>How it is used</h2>
      <ul>
        <li>To run the service: bills, statements, payments, receipts, reminders, reports, leases, repairs and messages.</li>
        <li>To send messages you or your landlord set up: email, SMS, in-app notices, phone notifications and, if connected, Facebook Messenger.</li>
        <li>To secure accounts, prevent misuse and fix problems.</li>
        <li>To bill landlords for their TenantHub subscription.</li>
      </ul>

      <h2>Who we share it with</h2>
      <p>Only with service providers that run parts of TenantHub for us, under their own security and privacy terms:</p>
      <ul>
        <li>Vercel (hosting) and Supabase (database and file storage)</li>
        <li>Resend (email) and Semaphore (SMS, when used)</li>
        <li>Meta (Facebook Messenger alerts, only for people who connect it)</li>
      </ul>
      <p>We may also disclose information when the law requires it.</p>

      <h2>Security</h2>
      <p>
        Data is sent over encrypted connections. Payment screenshots, ID copies, leases and similar files are kept in private storage and are
        only shown to people allowed to see them (for example the landlord&apos;s office and that tenant). Access is limited by role: tenants see
        only their own records; caretakers see only what their work needs.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep information while the landlord&apos;s account is active and as long as needed for the landlord&apos;s records and legal obligations.
        Landlords can delete tenants and their records; a final statement of account stays in the landlord&apos;s account until the landlord deletes it. When an account is deleted, its data is removed, except what we must keep by law
        (for example billing records).
      </p>

      <h2>Your rights</h2>
      <p>
        Under the Philippine Data Privacy Act of 2012 you may ask to access, correct or delete your personal information, object to its
        processing, and file a complaint with the National Privacy Commission. Tenants should first contact their landlord, who manages their
        records; you can also write to us at <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. To delete an account, see{" "}
        <Link href="/delete-account">Delete your account</Link>.
      </p>

      <h2>Children</h2>
      <p>TenantHub is meant for adults managing or renting property. It is not directed at children.</p>

      <h2>Changes</h2>
      <p>We may update this policy. The date at the top shows the latest version; important changes will be announced in the app.</p>
    </LegalPage>
  );
}
