/**
 * Guided tours: what each person is shown the first time they sign in, and
 * again whenever they restart it (Settings › Onboarding tour).
 *
 * Pure data — no database or React — so it can be unit tested. Each step
 * opens the page it talks about (href) and explains what it's for, how to use
 * it, and one tip. Steps for features the account switched off are left out.
 */
import type { FeatureKey } from "@/lib/features";

export type TourKey = "owner" | "advanced-billing" | "caretaker" | "tenant";

/** Icon names the tour panel knows how to draw. */
export type TourIcon =
  | "welcome" | "property" | "tenants" | "qr" | "payments" | "statements" | "reminders"
  | "contracts" | "operations" | "chat" | "listings" | "analytics" | "team" | "settings"
  | "calendar" | "approve" | "calculator" | "bank" | "bell" | "water" | "commission"
  | "meter" | "camera" | "wrench" | "home" | "receipt" | "documents" | "history" | "done";

export interface TourStep {
  id: string;
  title: string;
  /** Page opened behind the panel when this step is shown. */
  href?: string;
  icon: TourIcon;
  /** What it is for, in a sentence or two. */
  intro: string;
  /** How to use it, in the order you'd do it. */
  how: string[];
  tip?: string;
}

export interface Tour {
  key: TourKey;
  title: string;
  /** Labels for the panel's buttons, in the tour's language. */
  labels: { next: string; back: string; skip: string; done: string; open: string; minimize: string; step: string; of: string };
  steps: TourStep[];
}

const EN = { next: "Next", back: "Back", skip: "Skip tour", done: "Finish", open: "Open tour", minimize: "Minimize", step: "Step", of: "of" };
const CEB = { next: "Sunod", back: "Balik", skip: "Laktawan", done: "Human na", open: "Ablihi ang giya", minimize: "Itago", step: "Lakang", of: "sa" };

export interface OwnerTourContext {
  role: "LANDLORD" | "STAFF";
  /** Features switched off in Settings › Features. */
  off: ReadonlySet<FeatureKey | string>;
  advancedBilling: boolean;
}

/** The main app tour for the owner and staff logins. */
export function ownerTour(ctx: OwnerTourContext): Tour {
  const on = (k: FeatureKey) => !ctx.off.has(k);
  const owner = ctx.role === "LANDLORD";
  const steps: (TourStep | false)[] = [
    {
      id: "welcome", title: "Welcome to TenantHub", href: "/dashboard", icon: "welcome",
      intro: "TenantHub keeps your rooms, tenants, bills and payments in one place, and tells you who still owes you. This tour opens each part of the app and shows you how to use it. It takes about 3 minutes.",
      how: [
        "Everything follows one order: Property → rooms → tenants → bills → payments → reports.",
        "Home (this page) shows what needs your attention, then this month: collected, not due yet and overdue.",
        "The menu is in groups: Manage, Money, Contact tenants and Insights. Pages that belong together, like payments and who hasn't paid, are tabs at the top. Tap a group name to fold it away. On a phone, tap Menu at the bottom.",
        "The \"Set up your rentals\" checklist on this page tracks your first setup steps and disappears once they're done.",
      ],
      tip: "Use Next and Back to move through the tour. The page behind this box changes to the part being explained.",
    },
    {
      id: "properties", title: "1. Add your property and rooms", href: "/dashboard/properties", icon: "property",
      intro: "A property is a building you manage. Inside it you add each room or unit with its monthly rent.",
      how: [
        "Click \"Add Property\" and enter the building's name and address.",
        "Open the property and add each room or unit with its monthly rent.",
        "Vacant rooms can be advertised from Listings later.",
      ],
      tip: "Name rooms the way you and your tenants say them (G01, 201, Room A) — the same name shows on bills and receipts.",
    },
    {
      id: "tenants", title: "2. Add your tenants", href: "/dashboard/tenants", icon: "tenants",
      intro: "Each tenant is linked to a room, with their phone number, email and move-in date. They get their own login to see their balance and pay.",
      how: [
        "Click \"Add Tenant\", pick their room, and fill in their name, mobile number and move-in date.",
        "A 6-digit portal PIN is filled in for you. The tenant signs in with their mobile number and that PIN — it's emailed to them if you add an email, otherwise give it to them yourself.",
        "Open a tenant to see their bills, payments and messages in one place.",
      ],
      tip: "Add an email address too — receipts and statements are emailed automatically.",
    },
    {
      id: "payment-methods", title: "3. Show tenants how to pay you", href: "/dashboard/settings/payment-methods", icon: "qr",
      intro: "Add your GCash, Maya or bank details and QR codes here. Tenants see them on their Pay page.",
      how: [
        "Add each account you accept payments to, with the account name and number.",
        "Upload the QR code image so tenants can scan it straight from their phone.",
      ],
      tip: "Until this is filled in, tenants see \"Your landlord hasn't added payment details yet\".",
    },
    {
      id: "payments", title: "4. Bills and payments", href: "/dashboard/payments", icon: "payments",
      intro: "Every month each tenant gets a rent bill (plus electricity and water if you add them). This page shows what's paid, pending and overdue.",
      how: [
        "When a tenant uploads proof of payment, it shows here with a red number on Collection. Open it, check the screenshot, then Approve or Reject.",
        "Paid in cash? Open Collection › Who hasn't paid and tap \"Record payment\" beside the tenant.",
        "Once a bill is paid, the tenant is emailed a receipt automatically (you can turn this off in Settings).",
      ],
      tip: "Electricity and water can be approved separately from rent, so one late bill doesn't hold up the others.",
    },
    on("collections") && on("statement-billing") && {
      id: "collections", title: "5. Statements & billing (optional)", href: "/dashboard/collections", icon: "statements",
      intro: "For buildings that send one statement of account per tenant: rent, water by number of occupants, electricity, penalties and the running balance, as a PDF.",
      how: [
        "Pick the property and click \"Set up billing for this property\", then choose your billing days and rates.",
        "On Statements, click \"Prepare drafts\", check them, then issue. Tenants are emailed and see them under Bills.",
        "Water readings and the electric bill are under Utilities in the menu.",
      ],
      tip: "Properties without this keep the simple monthly bills from Payments — you can mix both.",
    },
    (on("automations") || on("reminders") || on("workflows")) && {
      id: "automations", title: "Reminders and automations", href: on("automations") ? "/dashboard/automations" : on("workflows") ? "/dashboard/workflows" : "/dashboard/reminders", icon: "reminders",
      intro: "Let TenantHub chase payments for you: rent, electricity and water reminders by email or SMS, before and after the due date.",
      how: [
        "Turn on the bill reminders you want and choose how many days before or after the due date they go out.",
        "Add your own one-message rules for anything else (for example, a welcome message on move-in).",
        "Everything sent is logged in Settings › Message history.",
      ],
    },
    on("contracts") && {
      id: "contracts", title: "Lease contracts", href: "/dashboard/contracts", icon: "contracts",
      intro: "Write or upload a lease and send it to the tenant to sign online, from their phone.",
      how: [
        "Create a contract from a template, type your own, or upload a PDF or Word file.",
        "Send it — the tenant signs with their finger, and you both get the signed copy.",
      ],
    },
    on("operations") && {
      id: "operations", title: "Move-ins, repairs, expenses and reports", href: "/dashboard/operations", icon: "operations",
      intro: "The day-to-day running of the building, grouped by what you're doing.",
      how: [
        "Maintenance › Move-in / move-out: household members, move-in checklists, deposits and move-outs.",
        "Maintenance › Repairs: repair requests from tenants become work orders for your caretaker.",
        "Utilities › Expenses: record what you spend so reports show real profit.",
        "Reports: income, collections, aging, expenses, cash flow — and \"Download all your data\" as Excel.",
      ],
    },
    on("channels") && {
      id: "channels", title: "Chat with tenants", href: "/dashboard/channels", icon: "chat",
      intro: "Group chats with your tenants, and private messages with each one, inside the app.",
      how: [
        "Create a group (for example, everyone in one building) and post announcements.",
        "For one tenant only, use Communicate › Messages.",
        "Tenants reply from the Chat tab in their portal — no personal number needed.",
      ],
    },
    on("listings") && {
      id: "listings", title: "Advertise vacant rooms", href: "/dashboard/listings", icon: "listings",
      intro: "Publish a public page for a vacant room, with photos and rent, to share on Facebook or anywhere.",
      how: ["Pick a vacant room, add photos and a description, and publish.", "Share the link on Facebook, Messenger or anywhere."],
    },
    {
      id: "analytics", title: "Analytics", href: "/dashboard/analytics", icon: "analytics",
      intro: "Charts of what you collected, what's still owed and how full your rooms are, month by month.",
      how: ["Open a chart to see the tenants and payments behind each number."],
    },
    owner && on("collections") && on("statement-billing") && ctx.advancedBilling && {
      id: "team", title: "Give your caretaker a login", href: "/dashboard/collections/settings", icon: "team",
      intro: "Your caretaker can have their own simple login to read water meters and see repair work orders — without seeing any money.",
      how: [
        "In Statements & billing › Setup, add the caretaker with their email and a password, and pick the properties they cover.",
        "They sign in at the normal login page and only see meter readings and work orders, in Bisaya.",
      ],
    },
    {
      id: "settings", title: "Settings and help", href: "/dashboard/settings", icon: "settings",
      intro: "Your account details, payment methods, automatic receipts, message and activity history, and which menu items you use.",
      how: [
        "Features: switch off menu items you don't need, so the app stays simple.",
        "Activity history: see who added, changed or removed what.",
        owner ? "Billing & plan: your TenantHub plan and renewals." : "Ask the owner for anything about the plan or billing.",
        "Help (bottom of the menu): send us a question any time.",
      ],
      tip: "Hard to read? Tap the AA button to make all the text bigger. Want to see this tour again? Settings › Onboarding tour › Restart.",
    },
  ];
  return { key: "owner", title: "Getting started", labels: EN, steps: steps.filter((s): s is TourStep => !!s) };
}

/** Shown to accounts with advanced billing rules (after the main tour). */
export function advancedBillingTour(ctx: { role: "LANDLORD" | "STAFF" }): Tour {
  const owner = ctx.role === "LANDLORD";
  const steps: (TourStep | false)[] = [
    {
      id: "intro", title: "Advanced billing: how it works", href: "/dashboard/collections", icon: "statements",
      intro: "Your account has advanced billing rules turned on. Each tenant gets one statement a month on their own billing day, it goes out on schedule, payments are credited as soon as they're sent, and the office checks the bank afterwards.",
      how: [
        "Pick your property, then open Setup › Advanced billing rules.",
        "\"Use the recommended rules\" fills in the standard settings in one click: release 7 days before, reminders 3 days before / on the day / 6 days after, whole-peso proration, water allowances, 8% commission and petty cash.",
        "You can change any rule there later.",
      ],
    },
    {
      id: "billing-day", title: "Give each tenant a billing day (15th or 30th)", href: "/dashboard/collections", icon: "calendar",
      intro: "Every tenant is billed once a month on their own day. A tenant without a day is never guessed — they're listed on Statements until you pick one.",
      how: [
        "Open the tenant from Statements & billing, then \"Billing day, occupants & exemption\".",
        "Choose the 15th or the 30th and set the number of occupants (it decides the water allowance).",
        "February's 30th-group bill falls on Feb 28 automatically.",
      ],
      tip: "Statements › \"needs a billing day\" lists anyone you haven't assigned yet.",
    },
    {
      id: "drafts", title: "Drafts, approval and release", href: "/dashboard/collections/statements", icon: "approve",
      intro: "Drafts are prepared 10 days before the billing day. At 8 AM the office gets an email listing drafts waiting for approval. 7 days before the billing day they're released to tenants — approved or not.",
      how: [
        "Pick the group (15th or 30th) and check the drafts.",
        "Click \"Approve … drafts together\". Drafts with a problem (no occupants, missing water) are skipped so you can look at them one by one.",
        "Each statement records whether it was approved by the office or released automatically.",
      ],
      tip: "Move-ins and move-outs are prorated by calendar days, rounded down to the whole peso.",
    },
    {
      id: "payments", title: "Payments credit right away — then check the bank", href: "/dashboard/payments", icon: "bank",
      intro: "When a tenant uploads a payment screenshot it's credited immediately and they see \"Thank you for your payment!\" with what's left to pay. The bank check is recorded separately.",
      how: [
        "Cash, very large amounts and repeated screenshots or reference numbers are held for you to review instead.",
        "On the tenant's page, use \"Bank check\" once you see the money in the bank (or record a discrepancy).",
        "For cash, \"Confirm cash deposit\" with that tenant's deposit slip.",
      ],
      tip: "You're emailed when a payment is credited, so you know what to look for in the bank.",
    },
    {
      id: "reminders", title: "Reminders send themselves", href: "/dashboard/collections/statements", icon: "bell",
      intro: "Tenants who still owe get a friendly reminder 3 days before the due date, one on the due date, and an overdue notice 6 days after.",
      how: ["Tenants who paid in full get nothing.", "Each reminder is sent once only; amounts waiting for review aren't counted as owed."],
    },
    {
      id: "water", title: "Water meters and your caretaker", href: "/dashboard/collections/water", icon: "water",
      intro: "Water is a base charge by number of occupants with an allowance. Use above the allowance becomes a proposed charge that you approve before it's billed.",
      how: [
        "Starting readings: the caretaker takes the first reading with a photo; you approve it under \"Starting readings\". Usage is only billed from an approved start.",
        "Proposed excess charges: approve to add them to the tenant's next statement, or reject.",
        "If a monthly reading was missed, enter a documented amount and the reason — it can't be approved as-is.",
        "Rooms the caretaker couldn't read are listed with the reason.",
      ],
    },
    {
      id: "money", title: owner ? "Commission and petty cash" : "Petty cash", href: owner ? "/dashboard/operations/reports" : "/dashboard/operations/petty-cash", icon: "commission",
      intro: owner
        ? "Reports › Commission shows the management fee on rent, water and electricity actually collected each month. Petty cash tracks the cash fund for small building expenses."
        : "Petty cash tracks the cash fund for small building expenses.",
      how: [
        ...(owner ? ["Open Reports, choose Commission and the month, then download as CSV if you need it."] : []),
        "Petty cash: Top up when cash is added, Spend for each purchase.",
        "When the balance drops to the alert level, the owner is emailed once with the amount needed to refill it.",
      ],
    },
  ];
  return { key: "advanced-billing", title: "Advanced billing", labels: EN, steps: steps.filter((s): s is TourStep => !!s) };
}

/** Caretaker login — in Bisaya, like the rest of the caretaker screens. */
export function caretakerTour(): Tour {
  return {
    key: "caretaker", title: "Giya", labels: CEB,
    steps: [
      {
        id: "welcome", title: "Maayong pag-abot!", href: "/caretaker", icon: "welcome",
        intro: "Diri nimo isulat ang basa sa metro sa tubig ug makita ang mga trabaho nga ayohon. Walay makita nga kwarta dinhi.",
        how: ["Duha ra ka bahin: \"Meter readings\" ug \"Work orders\" sa ibabaw."],
      },
      {
        id: "first-reading", title: "Unang basa: kuhaan og litrato", href: "/caretaker", icon: "camera",
        intro: "Kung bag-o ang kwarto, kinahanglan og litrato sa metro ug ang numero. Ipadala sa opisina aron aprobahan.",
        how: ["Pilia ang kwarto sa ibabaw.", "Isulat ang numero sa metro.", "Kuhaan og litrato ang metro, unya pindota ang \"Ipadala sa opisina\"."],
      },
      {
        id: "monthly", title: "Matag bulan: usa ka kwarto matag higayon", href: "/caretaker", icon: "meter",
        intro: "Ipakita ang miaging basa. Isulat ang bag-ong basa ug pindota ang \"I-save ug sunod\".",
        how: [
          "Kung mas ubos ang numero kaysa sa miaging basa, mogawas ang pahimangno. Susiha usab ang metro.",
          "Kung dili mabasa (sirado ang kwarto o guba ang metro), pindota ang \"Dili mabasa — laktawan\" ug pilia ang hinungdan.",
          "Berde ang kwarto nga nahuman na.",
        ],
      },
      {
        id: "work-orders", title: "Mga trabaho (Work orders)", href: "/caretaker/work-orders", icon: "wrench",
        intro: "Diri makita ang mga ayohon nga gi-report sa mga tenant ug gi-assign sa opisina.",
        how: ["Ablihi ang trabaho aron makita ang detalye, ang kwarto ug kung unsa ka dinalian.", "Ang opisina ang mo-update sa status inig human."],
        tip: "Gusto nimo makita usab kini nga giya? Pindota ang \"Giya\" sa ibabaw.",
      },
    ],
  };
}

export interface TenantTourContext {
  /** Their building sends statements (Bills tab instead of Pay). */
  billingEnabled: boolean;
  chatEnabled: boolean;
}

/** Tenant portal tour. */
export function tenantTour(ctx: TenantTourContext): Tour {
  const pay = ctx.billingEnabled ? "/tenant/billing" : "/tenant/pay";
  const steps: (TourStep | false)[] = [
    {
      id: "welcome", title: "Welcome to your tenant portal", href: "/tenant/dashboard", icon: "home",
      intro: "See what you owe, pay your landlord, download receipts and report repairs — all from your phone.",
      how: ["Home shows your balance and what's due next."],
      tip: "Add this page to your home screen so it opens like an app.",
    },
    {
      id: "pay", title: ctx.billingEnabled ? "Your bills" : "Paying rent", href: pay, icon: "payments",
      intro: ctx.billingEnabled
        ? "Each month you get a statement with your rent, water and electricity. It shows the due date and anything left from before."
        : "Your bills show here with their due dates.",
      how: [
        "Pay using the GCash, Maya or bank details shown under \"How to pay\".",
        "Take a screenshot of the payment, then upload it below with the amount and reference number.",
        ctx.billingEnabled ? "You'll see \"Thank you for your payment!\" with the amount left to pay." : "The office checks it and you get a receipt by email.",
      ],
      tip: "Cash? Pay the office in person and they record it for you.",
    },
    {
      id: "documents", title: "Receipts and documents", href: "/tenant/documents", icon: "documents",
      intro: "Every receipt, statement and your signed contract, ready to download as PDF.",
      how: ["Open one to view or download it."],
    },
    {
      id: "repairs", title: "Report a repair", href: "/tenant/maintenance", icon: "wrench",
      intro: "Something broken? Tell the office here and follow its progress.",
      how: ["Describe the problem and add a photo.", "You'll see when it's being worked on and when it's done."],
    },
    ctx.chatEnabled && {
      id: "chat", title: "Chat and notices", href: "/tenant/chat", icon: "chat",
      intro: "Message the office directly, and read group announcements for your building.",
      how: ["Notices has important announcements from your landlord."],
    },
    {
      id: "history", title: "Your history", href: "/tenant/history", icon: "history",
      intro: "All your past bills and payments in one list.",
      how: ["Want to see this tour again? Tap \"Show me around\" at the bottom of Home."],
    },
  ];
  return { key: "tenant", title: "Welcome", labels: EN, steps: steps.filter((s): s is TourStep => !!s) };
}
