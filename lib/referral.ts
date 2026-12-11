// "Where did you find us?" — asked on the signup form.
export const REFERRAL_SOURCES = [
  { value: "chatgpt", label: "ChatGPT" },
  { value: "claude", label: "Claude" },
  { value: "google", label: "Google" },
  { value: "facebook", label: "Facebook" },
  { value: "referral", label: "Someone referred me" },
] as const;

export type ReferralSource = (typeof REFERRAL_SOURCES)[number]["value"];

export const REFERRAL_VALUES = REFERRAL_SOURCES.map((s) => s.value) as [ReferralSource, ...ReferralSource[]];

/** "Facebook", or "Referred by Maria Santos" when a name was given. */
export function referralLabel(source: string | null | undefined, name?: string | null): string {
  if (!source) return "";
  if (source === "referral") return name?.trim() ? `Referred by ${name.trim()}` : "Referred by someone";
  return REFERRAL_SOURCES.find((s) => s.value === source)?.label ?? source;
}
