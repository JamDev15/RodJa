import { prisma } from "@/lib/prisma";
import { logMessage, type LogContext } from "@/lib/message-log";
import { openSecret } from "@/lib/secret-box";

/** Semaphore sender names: 3–11 letters or digits (spaces allowed inside). */
export const SENDER_NAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9 ]{1,9})[A-Za-z0-9]$/;

export function defaultSenderName(): string {
  return process.env.SEMAPHORE_SENDER_NAME || "TENANTHUB";
}

const SEMAPHORE = "https://api.semaphore.co/api/v4";

/**
 * Texts that belong to a landlord's own business — to their tenants, and the
 * rent/bill alerts their own automations send them. These go through the
 * landlord's own Semaphore account when they have connected one. Platform
 * texts (TenantHub billing, trials, leads) always use the platform account.
 */
const OWNER_ALERT_CATEGORIES = new Set(["reminder", "bill_reminder", "automation", "workflow"]);
export function usesAccountGateway(log?: LogContext): boolean {
  if (!log?.accountId) return false;
  if (log.recipientType === "tenant") return true;
  return log.recipientType === "owner" && OWNER_ALERT_CATEGORIES.has(log.category);
}

export interface SmsRoute {
  apiKey: string | null;
  sender: string | null;
  /** "account" = the landlord's own Semaphore account, "platform" = TenantHub's. */
  via: "account" | "platform";
}

/** The landlord's own Semaphore key and sender, or null. Never throws. */
export async function accountGateway(accountId: string): Promise<{ apiKey: string; sender: string | null } | null> {
  try {
    const row = await prisma.smsGateway.findUnique({ where: { accountId } });
    if (!row) return null;
    const apiKey = openSecret(row.apiKeyCipher);
    if (!apiKey) return null;
    const sender = row.senderName && SENDER_NAME_PATTERN.test(row.senderName) ? row.senderName : null;
    return { apiKey, sender };
  } catch {
    return null;
  }
}

/**
 * Which Semaphore account and sender name a text goes out through. A landlord
 * with their own Semaphore account uses it (and its sender name — or none, so
 * Semaphore uses that account's default). Otherwise the platform key, with the
 * admin-approved per-landlord sender name for tenant texts, or the default.
 * Never throws.
 */
export async function resolveSmsRoute(log?: LogContext): Promise<SmsRoute> {
  if (usesAccountGateway(log)) {
    const own = await accountGateway(log!.accountId!);
    if (own) return { apiKey: own.apiKey, sender: own.sender, via: "account" };
  }
  return { apiKey: process.env.SEMAPHORE_API_KEY || null, sender: await resolveSenderName(log), via: "platform" };
}

/**
 * The name a text goes out as on the platform account. Texts to a landlord's
 * tenants use that landlord's approved sender name when the platform admin
 * has set one; everything else uses the default. Never throws.
 */
export async function resolveSenderName(log?: LogContext): Promise<string> {
  const fallback = defaultSenderName();
  if (!log?.accountId || log.recipientType !== "tenant") return fallback;
  try {
    const row = await prisma.smsSenderName.findUnique({ where: { accountId: log.accountId }, select: { name: true } });
    return row?.name && SENDER_NAME_PATTERN.test(row.name) ? row.name : fallback;
  } catch {
    return fallback;
  }
}

/** Whether the platform's own Semaphore key is set. */
export function isSmsConfigured(): boolean {
  return !!process.env.SEMAPHORE_API_KEY;
}

/** Whether texts for this landlord can go out at all (their own key or the platform's). */
export async function isSmsConfiguredFor(accountId: string | null | undefined): Promise<boolean> {
  if (accountId && (await accountGateway(accountId))) return true;
  return isSmsConfigured();
}

/** Semaphore answers 200 with an array of queued messages, or with field errors. */
async function readSemaphoreReply(res: Response): Promise<{ ok: boolean; detail: string }> {
  const text = await res.text().catch(() => "");
  const detail = text.replace(/\s+/g, " ").slice(0, 200);
  if (!res.ok) return { ok: false, detail };
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data)) {
      const failed = data.find((m) => typeof m?.status === "string" && m.status.toLowerCase() === "failed");
      return failed ? { ok: false, detail } : { ok: true, detail };
    }
    if (data && typeof data === "object") return { ok: false, detail };
  } catch {
    /* not JSON — trust the status code */
  }
  return { ok: true, detail };
}

/** Low-level send through a given Semaphore key. */
export async function sendViaSemaphore(apiKey: string, to: string, message: string, sender: string | null): Promise<{ ok: boolean; error: string | null }> {
  try {
    const res = await fetch(`${SEMAPHORE}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apikey: apiKey, number: to, message, ...(sender ? { sendername: sender } : {}) }),
    });
    const reply = await readSemaphoreReply(res);
    if (reply.ok) return { ok: true, error: null };
    return { ok: false, error: `Semaphore responded ${res.status} (sender ${sender ?? "default"})${reply.detail ? `: ${reply.detail}` : ""}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Account status and credit balance for a Semaphore key — used to check a key before saving it. */
export async function semaphoreAccountInfo(apiKey: string): Promise<{ ok: true; name: string; status: string; credits: number } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${SEMAPHORE}/account?apikey=${encodeURIComponent(apiKey)}`, { cache: "no-store" });
    const text = await res.text().catch(() => "");
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text); } catch { /* ignore */ }
    if (!res.ok || !data || typeof data !== "object" || !("account_id" in data)) {
      return { ok: false, error: res.status === 401 || res.status === 403 || !text ? "Semaphore didn't accept that API key" : `Semaphore responded ${res.status}: ${text.replace(/\s+/g, " ").slice(0, 160)}` };
    }
    return {
      ok: true,
      name: String(data.account_name ?? ""),
      status: String(data.status ?? ""),
      credits: Number(data.credit_balance ?? 0) || 0,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Sends through Semaphore (PH SMS gateway), via the landlord's own account
 * when they have one, else the platform's. When a log context is given the
 * attempt is recorded in Message History — including "not configured" so an
 * owner can see why an SMS they expected never arrived.
 */
export async function sendSMS(to: string, message: string, log?: LogContext): Promise<boolean> {
  const route = await resolveSmsRoute(log);
  let ok = false;
  let error: string | null = null;

  if (!route.apiKey) {
    error = log?.accountId
      ? "SMS isn't set up: connect your Semaphore account in Settings › SMS"
      : "SMS is not configured on this server";
  } else {
    const res = await sendViaSemaphore(route.apiKey, to, message, route.sender);
    ok = res.ok;
    error = res.error;
    if (!ok && error && route.via === "platform" && log?.accountId && /not yet been approved|top-up|insufficient|credit/i.test(error)) {
      error += " — connect your own Semaphore account in Settings › SMS to send from your account";
    }
  }

  if (log) {
    const from = route.sender ?? "Semaphore default";
    await logMessage({ ...log, channel: "sms", to, subject: route.via === "account" ? `${from} (your Semaphore)` : from, body: message, status: ok ? "sent" : "failed", error });
  }
  return ok;
}

export function buildReminderMessage(
  tenantName: string,
  amount: number,
  dueDate: Date,
  trigger: string,
  landlordName: string,
  /** "rent", or "bills" when more than the rent is unpaid. */
  what = "rent",
  /** Each unpaid bill, e.g. "Rent ₱3,000, Water ₱108". */
  breakdown = ""
): string {
  const list = breakdown ? ` (${breakdown})` : "";
  const formatted = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 0,
  }).format(amount);
  const date = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric" }).format(dueDate);

  if (trigger.includes("before")) {
    const days = trigger.split("days_")[0];
    return `Hi ${tenantName}, your ${what} of ${formatted}${list} is due on ${date}. Please pay on time. - ${landlordName}`;
  }
  if (trigger === "due_date") {
    return `Hi ${tenantName}, your ${what} of ${formatted}${list} is due TODAY. Pay now via GCash/Maya. - ${landlordName}`;
  }
  const days = trigger.split("days_")[0];
  return `Hi ${tenantName}, your ${what} of ${formatted}${list} is ${days} day(s) OVERDUE. Please settle immediately. - ${landlordName}`;
}
