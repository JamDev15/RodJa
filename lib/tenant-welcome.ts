import { prisma } from "@/lib/prisma";
import { APP_URL, emailLayout, escapeHtml, sendEmail } from "@/lib/email";

export type LoginEmailResult = "sent" | "failed" | "no_email";

const peso = (n: number) => `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Emails a tenant their portal login (phone + PIN).
 * - "welcome": right after the owner adds them, with what the portal is for.
 * - "pin_reset": after the owner sets a new PIN.
 * The PIN is only known in plain text at the moment it's set, so this is
 * called from the create/update routes. Never throws.
 */
export async function sendTenantLoginEmail(tenantId: string, pin: string, kind: "welcome" | "pin_reset"): Promise<LoginEmailResult> {
  try {
    const t = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true, name: true, email: true, phone: true, dueDay: true,
        unit: {
          select: {
            unitNumber: true, rentAmount: true,
            property: { select: { name: true, account: { select: { id: true, name: true, email: true, gcashNumber: true, mayaNumber: true, bankDetails: true } } } },
          },
        },
      },
    });
    if (!t?.email) return "no_email";

    const account = t.unit.property.account;
    const loginUrl = `${APP_URL}/tenant/login`;
    const place = `${t.unit.property.name} – Unit ${t.unit.unitNumber}`;
    const e = escapeHtml;

    const loginBox = `
      <div style="background:#f3f4f6;border-radius:10px;padding:16px;margin:16px 0">
        <p style="margin:0 0 6px">Phone number: <strong>${e(t.phone)}</strong></p>
        <p style="margin:0">PIN: <strong style="letter-spacing:2px">${e(pin)}</strong></p>
      </div>
      <p><a href="${loginUrl}" style="display:inline-block;background:#2563eb;color:#fff;padding:11px 22px;border-radius:8px;text-decoration:none;font-weight:600">Open my tenant portal</a></p>
      <p style="color:#6b7280;font-size:13px">Or go to ${e(loginUrl)}. Keep your PIN private. If you forget it, ask ${e(account.name)} to reset it.</p>`;

    let subject: string;
    let inner: string;
    if (kind === "welcome") {
      const payTo = [
        account.gcashNumber && `GCash: ${e(account.gcashNumber)}`,
        account.mayaNumber && `Maya: ${e(account.mayaNumber)}`,
        account.bankDetails && `Bank: ${e(account.bankDetails)}`,
      ].filter(Boolean);
      subject = `Welcome to ${t.unit.property.name}: your tenant portal login`;
      inner = `
        <h2 style="margin:0 0 8px">Welcome, ${e(t.name)}!</h2>
        <p>${e(account.name)} has set up your tenant portal for <strong>${e(place)}</strong>.</p>
        <h3 style="margin:20px 0 4px;font-size:15px">How to log in</h3>
        ${loginBox}
        <h3 style="margin:20px 0 4px;font-size:15px">What you can do in the portal</h3>
        <ul style="padding-left:18px;margin:6px 0">
          <li>See your balance and bills</li>
          <li>Upload proof of payment (GCash, Maya or bank screenshot)</li>
          <li>Get receipts once your payment is confirmed</li>
          <li>Request repairs and read notices from the office</li>
        </ul>
        <h3 style="margin:20px 0 4px;font-size:15px">Your rent</h3>
        <p style="margin:6px 0">${peso(t.unit.rentAmount)} a month, due on the ${ordinal(t.dueDay)} of each month.</p>
        ${payTo.length ? `<p style="margin:6px 0">Pay to:<br>${payTo.join("<br>")}</p>` : ""}
        <p style="margin-top:16px">Questions? Just reply to this email to reach ${e(account.name)}.</p>`;
    } else {
      subject = `Your new tenant portal PIN for ${t.unit.property.name}`;
      inner = `
        <h2 style="margin:0 0 8px">Your PIN was reset</h2>
        <p>Hi ${e(t.name)}, ${e(account.name)} set a new PIN for your tenant portal (${e(place)}). Your old PIN no longer works.</p>
        ${loginBox}
        <p style="color:#6b7280;font-size:13px">Didn't expect this? Reply to this email to let ${e(account.name)} know.</p>`;
    }

    const html = emailLayout(inner, `${e(account.name)} · sent with TenantHub`);
    const ok = await sendEmail({
      to: t.email,
      subject,
      html,
      replyTo: account.email,
      log: { accountId: account.id, tenantId: t.id, recipientType: "tenant", recipientName: t.name, category: "welcome" },
    });
    return ok ? "sent" : "failed";
  } catch (err) {
    console.error("[tenant-welcome] failed:", err);
    return "failed";
  }
}
