import { prisma } from "@/lib/prisma";
import { logMessage, type LogContext } from "@/lib/message-log";

/** Semaphore sender names: 3–11 letters or digits (spaces allowed inside). */
export const SENDER_NAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9 ]{1,9})[A-Za-z0-9]$/;

export function defaultSenderName(): string {
  return process.env.SEMAPHORE_SENDER_NAME || "TENANTHUB";
}

/**
 * The name a text goes out as. Texts to a landlord's tenants use that
 * landlord's approved sender name when the platform admin has set one;
 * everything else (texts to owners, leads, platform mail) uses the default.
 * Never throws — if the lookup fails for any reason the default is used.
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

export function isSmsConfigured(): boolean {
  return !!process.env.SEMAPHORE_API_KEY;
}

/**
 * Sends through Semaphore (PH SMS gateway). When a log context is given the
 * attempt is recorded in Message History — including "not configured" so an
 * owner can see why an SMS they expected never arrived.
 */
export async function sendSMS(to: string, message: string, log?: LogContext): Promise<boolean> {
  const apiKey = process.env.SEMAPHORE_API_KEY;
  let ok = false;
  let error: string | null = null;
  const sender = await resolveSenderName(log);

  if (!apiKey) {
    error = "SMS is not configured on this server";
  } else {
    try {
      const res = await fetch("https://api.semaphore.co/api/v4/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apikey: apiKey,
          number: to,
          message,
          sendername: sender,
        }),
      });
      ok = res.ok;
      if (!ok) {
        const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
        error = `Semaphore responded ${res.status} (sender ${sender})${detail ? `: ${detail}` : ""}`;
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }

  if (log) {
    await logMessage({ ...log, channel: "sms", to, subject: sender, body: message, status: ok ? "sent" : "failed", error });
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
