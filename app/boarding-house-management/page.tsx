import type { Metadata } from "next";
import { UseCasePage } from "@/components/public/use-case-page";

export const metadata: Metadata = {
  title: "Boarding house and dorm management system",
  description: "Manage a boarding house, dorm or bedspace in the Philippines: rent per room or bed, submeter bills, SMS reminders, GCash payment proof and caretaker logins.",
  alternates: { canonical: "/boarding-house-management" },
  openGraph: { url: "/boarding-house-management" },
};

export default function Page() {
  return (
    <UseCasePage
      data={{
        eyebrow: "For boarding houses, dorms and bedspaces",
        title: <>Boarding house management, <em>without the notebook.</em></>,
        intro: "Many tenants, small amounts and different move-in dates. TenantHub keeps each boarder's rent, kuryente and tubig in its own record, and sends the reminders for you.",
        jobs: [
          { title: "Know who has paid, bed by bed", body: "Set up each room or bed with its own rent. The monthly list shows who is paid, partial or late, so you don't have to knock on every door to find out." },
          { title: "Split kuryente and tubig fairly", body: "Enter each room's submeter readings and the bill is computed for you. If the building shares one water meter, charge a set amount per person instead." },
          { title: "Let the caretaker help, safely", body: "Give your caretaker a separate login for meter readings and repair updates. They don't see your collections or your account settings." },
          { title: "Remind everyone at once", body: "Boarders get an SMS or email before their own due date. Reminders stop when they pay, so the ones who are on time aren't bothered." },
          { title: "Accept GCash without the mess", body: "Each boarder uploads a screenshot in the tenant portal. You approve it with one tap and the receipt goes out." },
          { title: "Fill empty beds faster", body: "Turn on a public page for any property, showing its vacant rooms and prices. Share the link in Facebook groups instead of retyping the details." },
        ],
        table: {
          heading: "How to set it up",
          intro: "Start with one building and add the rest later.",
          rows: [
            ["Private rooms", "Add each room as a unit, with its monthly rent."],
            ["Bedspaces", "Add each bed as its own unit, such as Room 2, Bed A."],
            ["Students", "Set the due date that suits their allowance, and add a guardian's number to the notes."],
            ["Shared electricity", "Use a submeter per room, or add a fixed monthly charge."],
            ["Shared water", "Charge a set amount for each person in the room."],
          ],
        },
        links: [
          { href: "/tools/submeter-electric-bill-calculator", label: "Free submeter bill calculator" },
          { href: "/tools/rent-receipt-generator", label: "Free rent receipt generator" },
          { href: "/features", label: "All TenantHub features" },
        ],
        faq: [
          { q: "Can I use TenantHub for bedspaces?", a: "Yes. Add each bed as its own unit so every bedspacer has a separate rent, balance and receipt, even in the same room." },
          { q: "Do my boarders need to install an app?", a: "No. The tenant portal opens in any phone browser. They sign in with their phone number and a PIN from you." },
          { q: "Can my caretaker enter meter readings?", a: "Yes. Caretakers get their own login for meter readings and repairs, without access to your payments or settings." },
          { q: "What if a boarder has no email?", a: "Reminders can go out by SMS, so a phone number is enough." },
          { q: "Does it work for a small boarding house?", a: "Yes. It works the same for five rooms or a hundred, and every plan includes every feature." },
        ],
      }}
    />
  );
}
