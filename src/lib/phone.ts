/**
 * One format for Indian mobile numbers everywhere: 10 digits, starting 6-9.
 *
 * The same number used to be saved as "+919876543210" (staff) and as
 * "9876543210" (members, masjid admins), so a uniqueness check on one form
 * missed the other. Every write and every lookup goes through this function.
 *
 * Accepts spaces, dashes, dots and brackets, a leading +91 / 91 / 0.
 * Returns null for anything that is not a valid mobile number.
 */
export function normalizeMobile(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let digits = String(raw).trim().replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) {
    if (!digits.startsWith("+91")) return null;
    digits = digits.slice(3);
  } else if (/^91\d{10}$/.test(digits)) {
    digits = digits.slice(2);
  } else if (/^0\d{10}$/.test(digits)) {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** "98765 43210" style, for showing a number to people. */
export function formatMobile(mobile: string | null | undefined): string {
  const n = normalizeMobile(mobile);
  return n ? `${n.slice(0, 5)} ${n.slice(5)}` : (mobile ?? "");
}

/** Only the last 4 digits, for logs and reports. */
export function maskMobile(mobile: string | null | undefined): string {
  const n = normalizeMobile(mobile) ?? String(mobile ?? "").replace(/\D/g, "");
  return n.length >= 4 ? `******${n.slice(-4)}` : "(blank)";
}

/**
 * What a person typed in the login box: a mobile number (the normal case) or,
 * for people who still use it, an email address.
 */
export function parseLoginId(raw: string | null | undefined): { mobile: string } | { email: string } | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  if (v.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? { email: v.toLowerCase() } : null;
  const mobile = normalizeMobile(v);
  return mobile ? { mobile } : null;
}
