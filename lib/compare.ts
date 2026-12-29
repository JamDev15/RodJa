// Facts for /best-rental-management-apps-philippines. Everything about another
// app comes from that app's own website. When you re-check them, update the
// rows and CHECKED_ON together. Write "Not listed" for anything a site doesn't
// say; never guess.

import { CUSTOM_FROM, PLANS, STARTER, TRIAL_DAYS, peso } from "@/lib/pricing";

/** The day every row was last checked (YYYY-MM-DD). */
export const CHECKED_ON = "2026-12-30";

export interface ComparedApp {
  name: string;
  url: string;
  ours?: boolean;
  bestFor: string;
  price: string;
  freeOption: string;
  sms: string;
  payments: string;
  contracts: string;
  runsOn: string;
  goodToKnow: string;
}

export const APPS: ComparedApp[] = [
  {
    name: "TenantHub",
    url: "/",
    ours: true,
    bestFor: "Owners who want reminders, submeter bills, proof of payment and signed leases in one plan",
    price: `${PLANS.map((p) => peso(p.price)).join(", ")} a month by number of tenants; Custom from ${peso(CUSTOM_FROM)}`,
    freeOption: `${TRIAL_DAYS}-day trial, no free plan`,
    sms: "Yes, on every plan",
    payments: "Tenants pay your GCash, Maya or bank and upload proof",
    contracts: "Yes, with e-signatures",
    runsOn: "Browser; can be added to the home screen",
    goodToKnow: `Units are unlimited and every plan has every feature. There is no free plan, and the trial is short. If you have only a few rooms, a free app below may be enough.`,
  },
  {
    name: "RentCircle",
    url: "https://www.rentcircle.ph/landlords",
    bestFor: "Owners who want online rent payments and a phone app",
    price: "₱399 (25 tenants), ₱1,099 (50), ₱3,499 (100) a month",
    freeOption: "7-day trial",
    sms: "Yes, 50 to 200 credits a month",
    payments: "Online payment by GCash and Maya",
    contracts: "Lease upload and notarization service",
    runsOn: "Browser, Android and iPhone",
    goodToKnow: "SMS credits are limited by plan, with add-on packs. The site doesn't mention submeter billing.",
  },
  {
    name: "ArmaRenta",
    url: "https://armarenta.com/",
    bestFor: "Small landlords who want to start free and add SMS later",
    price: "₱199 (10 units), ₱699 (30), ₱1,499 (75) a month",
    freeOption: "Free plan for up to 3 units",
    sms: "Paid plans, 20 to 400 a month",
    payments: "Tenants send GCash, Maya or bank proof",
    contracts: "Yes, tenants sign online",
    runsOn: "Browser",
    goodToKnow: "Splitting utility bills starts on the ₱699 plan, and staff logins are listed on the ₱1,499 plan.",
  },
  {
    name: "MagpaUpa",
    url: "https://magpaupa.com/",
    bestFor: "Landlords who want a long trial and contracts ready to notarize",
    price: "₱199 (5 units), ₱499 (15), ₱1,499 (50), ₱3,999 (unlimited) a month",
    freeOption: "Free plan for up to 3 units, plus 90 days free on Growth",
    sms: "Not listed; sends email reminders",
    payments: "Tenants send proof of payment in the portal",
    contracts: "Yes, with e-signatures",
    runsOn: "Browser",
    goodToKnow: "Priced by unit, and a dorm room counts as one unit. That helps if many boarders share a room.",
  },
  {
    name: "BoardHub",
    url: "https://boardhubph.com/",
    bestFor: "Boarding houses on a small budget",
    price: "₱149 a month, or ₱1,428 a year, with no tenant limit",
    freeOption: "Free plan for 1 boarding house, 10 rooms and 15 tenants",
    sms: "Reminders are mentioned, but not how they are sent",
    payments: "Tenants send GCash, Maya or bank proof",
    contracts: "Not listed",
    runsOn: "Browser; can be installed on phones",
    goodToKnow: "The lowest paid price here for a large boarding house. Ask about SMS reminders and contracts if you need them.",
  },
  {
    name: "Rentmo",
    url: "https://rentmo.cc/",
    bestFor: "Owners who only need a simple rent list on Android",
    price: "₱149 (30 tenants), ₱299 (unlimited) a month",
    freeOption: "Free plan for 8 rooms and 10 tenants",
    sms: "Not listed",
    payments: "Marks rent paid, partial or unpaid; tenant proof not listed",
    contracts: "Not listed",
    runsOn: "Android",
    goodToKnow: "Tracks paid, partial and unpaid rent, plus utilities. The site doesn't mention a tenant portal.",
  },
  {
    name: "MyRentals",
    url: "https://myrentals.ph/",
    bestFor: "Landlords who want invoices and contracts on a free plan",
    price: "See their site for paid plans",
    freeOption: "Free plan with no time limit",
    sms: "Not listed; sends email reminders",
    payments: "Online payment is marked coming soon",
    contracts: "Yes",
    runsOn: "Not listed",
    goodToKnow: "You pay for active tenants only, so vacant units cost nothing.",
  },
  {
    name: "Collo",
    url: "https://collo.ph/",
    bestFor: "Condo boards, HOAs and property companies with staff",
    price: "From ₱5,000 a month, by quote",
    freeOption: "Demo only",
    sms: "Yes",
    payments: "Online by GCash, Maya, card and bank",
    contracts: "Lease records; e-signing not listed",
    runsOn: "Android and iPhone app for owners and tenants",
    goodToKnow: "Built for bigger operations, with maintenance and association dues. Likely more than a small boarding house needs.",
  },
];

export const COMPARE_ROWS: { key: "price" | "freeOption" | "sms" | "payments" | "contracts" | "runsOn"; label: string }[] = [
  { key: "price", label: "Price" },
  { key: "freeOption", label: "Free option" },
  { key: "sms", label: "SMS reminders" },
  { key: "payments", label: "Rent payments" },
  { key: "contracts", label: "Contracts" },
  { key: "runsOn", label: "Works on" },
];

export const COMPARE_FAQ = [
  {
    q: "What is the best rental management app in the Philippines?",
    a: `It depends on your size. For a few rooms, start with a free plan such as ArmaRenta, MagpaUpa, BoardHub or Rentmo. For SMS reminders, submeter billing, proof of payment and signed leases in one plan, consider TenantHub, from ${peso(STARTER.price)} a month for up to 20 tenants. For condos and property companies, look at Collo.`,
  },
  {
    q: "Is there a free app for boarding house owners?",
    a: "Yes. BoardHub is free for one boarding house with up to 10 rooms and 15 tenants, and Rentmo is free for up to 8 rooms and 10 tenants. ArmaRenta and MagpaUpa are free for up to 3 units.",
  },
  {
    q: "Which apps send SMS reminders to tenants?",
    a: "TenantHub, RentCircle, ArmaRenta's paid plans and Collo list SMS reminders on their websites. RentCircle and ArmaRenta set a monthly limit on each plan.",
  },
  {
    q: "Should I choose pricing per unit or per tenant?",
    a: "Count both. If several boarders share a room, per-unit pricing can cost less. If you have many vacant units, per-tenant pricing means you don't pay for the empty ones.",
  },
  {
    q: "Can I try an app before moving all my records?",
    a: "Yes, and you should. Add one property with a few tenants, send yourself a test bill, and ask one tenant to use it before you move the rest.",
  },
];
