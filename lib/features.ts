import { prisma } from "@/lib/prisma";
import { statementBillingVisibility, STATEMENT_BILLING_FEATURE } from "@/lib/statement-billing-visibility";

/**
 * Dashboard features: what each one is for (shown under "What is this?") and
 * whether an owner can switch it off in Settings › Features.
 *
 * Core features can't be switched off: the app doesn't work without them.
 */
export type FeatureKey =
  | "overview" | "properties" | "tenants" | "payments" | "billing" | "settings"
  | "collections" | "statement-billing" | "operations" | "contracts" | "reminders"
  | "automations" | "workflows" | "messages" | "listings" | "channels";

export interface FeatureInfo {
  key: FeatureKey;
  label: string;
  href: string;
  optional: boolean;
  /** One line, shown in Settings › Features. */
  summary: string;
  /** Shown when "What is this?" is opened. */
  details: string[];
  /** What switching it off does beyond hiding it, if anything. */
  offNote?: string;
}

export const FEATURES: FeatureInfo[] = [
  {
    key: "overview", label: "Home", href: "/dashboard", optional: false,
    summary: "This month at a glance.",
    details: [
      "Shows what you've collected this month, what's pending and what's overdue, plus your units and occupancy.",
      "\"Needs your attention\" lists what to do next. Collection › Who hasn't paid lists every tenant with an unpaid balance.",
    ],
  },
  {
    key: "properties", label: "Properties", href: "/dashboard/properties", optional: false,
    summary: "Your buildings and their units.",
    details: [
      "Add each building you manage and the rooms or units inside it, with their monthly rent.",
      "Tenants, payments and reports are all organised by property.",
    ],
  },
  {
    key: "tenants", label: "Tenants", href: "/dashboard/tenants", optional: false,
    summary: "Everyone renting from you.",
    details: [
      "Add a tenant to a unit with their contact details and move-in date.",
      "Each tenant gets a portal login (phone number and PIN) to see their balance and upload payment proof.",
    ],
  },
  {
    key: "payments", label: "Payments", href: "/dashboard/payments", optional: false,
    summary: "Rent and bills, paid and unpaid.",
    details: [
      "Record payments, review proof that tenants upload, and see what each tenant still owes.",
      "Marking a bill paid can email the tenant a receipt automatically.",
    ],
  },
  {
    key: "collections", label: "Utility & billing tools", href: "/dashboard/collections/water", optional: true,
    summary: "Water and electricity tracking, plus statement billing where available.",
    details: [
      "Water and electricity readings are under Utilities. Normal monthly bills remain in the Monthly Bill Tracker.",
      "If your platform administrator has enabled statement billing, the Statements & billing tab is also available.",
    ],
    offNote: "Statements already set up for a property keep being prepared; only the menu and pages are hidden.",
  },
  {
    key: "operations", label: "Move-ins, repairs & expenses", href: "/dashboard/operations", optional: true,
    summary: "Move-ins, repairs, expenses, private messages and reports.",
    details: [
      "Maintenance › Move-in / move-out: household members, move-in checklists, deposits, lease terms and move-outs.",
      "Maintenance › Repairs: requests and work orders for caretakers. Communicate: private messages with tenants, and announcements.",
      "Utilities › Expenses: receipts, petty cash and building utility bills, with 8 downloadable reports.",
      "Reports also has \"Download all your data\": every record as Excel or CSV, for one month, one year or all time.",
    ],
  },
  {
    key: "contracts", label: "Contracts", href: "/dashboard/contracts", optional: true,
    summary: "Lease contracts tenants sign online, typed or uploaded as PDF or Word.",
    details: [
      "Write a lease from the ready-made template, or upload your own PDF or Word file (drag and drop).",
      "You sign first, then the tenant reads and signs from their phone, with no account needed. For an uploaded PDF you can choose signatures on every page or only the last page.",
      "When the tenant signs, you and the tenant both get the signed PDF by email. It can also be downloaded anytime.",
    ],
  },
  {
    key: "channels", label: "Group chats", href: "/dashboard/channels", optional: true,
    summary: "Group chats with your tenants.",
    details: [
      "Create a group chat with a name and photo (e.g. \"Building A\" or \"2nd floor\") and add the tenants who should be in it.",
      "Everyone in the group sees the messages. Tenants reply from their portal under Chat; you can make a group announcement-only.",
      "Schedule a message for later, set an automatic update that posts every week or month, and tick \"Also email everyone\" for important news.",
      "For a private conversation with one tenant use Communicate › Messages instead.",
    ],
    offNote: "Tenants can't open group chats while this is off; nothing is deleted.",
  },
  {
    key: "reminders", label: "Built-in reminders", href: "/dashboard/reminders", optional: true,
    summary: "Automatic rent-due reminders.",
    details: [
      "Choose how many days before the due date tenants are reminded, and by email, SMS or the tenant portal.",
      "The simplest way to cut late payments. For custom messages use Automations; for multi-step follow-ups use Workflows.",
    ],
    offNote: "Rent reminders stop being sent while this is off.",
  },
  {
    key: "automations", label: "Reminders & automations", href: "/dashboard/automations", optional: true,
    summary: "Your own one-message rules.",
    details: [
      "Each rule sends one message on a schedule, e.g. \"3 days before rent is due, email and SMS the tenant\".",
      "Can skip tenants who already paid. Everything sent appears in Message History.",
      "Need several steps with waits in between? Use the Multi-step follow-ups tab (Workflows) on the same page.",
    ],
    offNote: "Automation messages stop being sent while this is off.",
  },
  {
    key: "workflows", label: "Workflows", href: "/dashboard/workflows", optional: true,
    summary: "Multi-step follow-up sequences.",
    details: [
      "A sequence of steps over several days, e.g. send the invoice on the 1st, wait 3 days, SMS reminder, then alert you if still unpaid.",
      "Stops on its own once that month's bills are paid.",
      "Need just one message? Use the Single messages tab (Automations) on the same page.",
    ],
    offNote: "Workflow steps are paused while this is off and continue when it's turned back on.",
  },
  {
    key: "messages", label: "Message History", href: "/dashboard/messages", optional: true,
    summary: "A log of everything sent.",
    details: [
      "Every reminder, invoice, receipt, contract and automation sent to your tenants and to you, with its status.",
      "Useful when a tenant says they never got a message.",
    ],
    offNote: "Messages are still logged; only the page is hidden.",
  },
  {
    key: "listings", label: "Listings", href: "/dashboard/listings", optional: true,
    summary: "Advertise vacant units publicly.",
    details: [
      "Submit a property or vacant unit to the public TenantHub listings page so new tenants can find it.",
    ],
  },
  {
    key: "billing", label: "Billing", href: "/dashboard/billing", optional: false,
    summary: "Your TenantHub subscription.",
    details: [
      "Your current plan, trial and payment history for your TenantHub account. This is not your tenants' rent.",
    ],
  },
  {
    key: "settings", label: "Settings", href: "/dashboard/settings", optional: false,
    summary: "Account details and preferences.",
    details: [
      "Your business name, payment details shown to tenants (GCash, Maya, bank), your password and which features are switched on.",
    ],
  },
];

export const OPTIONAL_FEATURES = FEATURES.filter((f) => f.optional);

export function featureInfo(key: FeatureKey): FeatureInfo {
  return FEATURES.find((f) => f.key === key)!;
}

export function isOptionalFeature(key: string): key is FeatureKey {
  return OPTIONAL_FEATURES.some((f) => f.key === key);
}

/**
 * Features this account has switched off. Never throws: if the settings table
 * can't be read (e.g. its migration hasn't run yet) everything stays on.
 */
export async function disabledFeatures(accountId: string | undefined | null): Promise<Set<FeatureKey>> {
  if (!accountId) return new Set();
  try {
    const [rows, statement] = await Promise.all([
      prisma.accountFeature.findMany({ where: { accountId, enabled: false }, select: { feature: true } }),
      statementBillingVisibility(accountId),
    ]);
    const off = new Set<FeatureKey>(rows.map((r) => r.feature).filter(isOptionalFeature));
    if (!statement.visible) off.add(STATEMENT_BILLING_FEATURE);
    return off;
  } catch (err) {
    console.error("[features] could not read feature settings; treating all as on:", err);
    return new Set();
  }
}

/** Accounts that have switched a feature off (for background sweeps). Never throws. */
export async function accountsWithFeatureOff(feature: FeatureKey): Promise<string[]> {
  try {
    const rows = await prisma.accountFeature.findMany({ where: { feature, enabled: false }, select: { accountId: true } });
    return rows.map((r) => r.accountId);
  } catch (err) {
    console.error("[features] could not read feature settings; treating all as on:", err);
    return [];
  }
}

export async function setFeature(accountId: string, feature: FeatureKey, enabled: boolean): Promise<void> {
  await prisma.accountFeature.upsert({
    where: { accountId_feature: { accountId, feature } },
    create: { accountId, feature, enabled },
    update: { enabled },
  });
}

