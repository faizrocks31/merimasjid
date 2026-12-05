import { normalizeMobile } from "@/lib/phone";

/**
 * Checks for the two-step "add member" form. Pure functions, so the browser
 * shows the same errors the server would give. The server still checks
 * everything again (and the one-number-one-member rule, which needs the database).
 */

export type MemberFormError =
  | "required"
  | "tooLong"
  | "nameChars"
  | "mobile"
  | "altSame"
  | "email"
  | "dateInvalid"
  | "dateFuture"
  | "status";

export type MemberFormErrors = Partial<Record<string, MemberFormError>>;

export interface Step1Values {
  fullName: string;
  fatherName: string;
  phone: string;
  address: string;
}

export interface Step2Values {
  alternatePhone: string;
  email: string;
  joinDate: string;
  status: string;
}

export const STEP1_FIELDS = ["fullName", "fatherName", "phone", "address"] as const;
export const STEP2_FIELDS = ["alternatePhone", "email", "joinDate", "status"] as const;

const NAME_RE = /^[\p{L}\p{M}\s.\-'’]+$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateStep1(v: Step1Values): MemberFormErrors {
  const e: MemberFormErrors = {};
  const name = v.fullName.trim();
  if (!name) e.fullName = "required";
  else if (name.length > 200) e.fullName = "tooLong";
  else if (!NAME_RE.test(name)) e.fullName = "nameChars";

  if (v.fatherName.trim().length > 150) e.fatherName = "tooLong";

  if (!v.phone.trim()) e.phone = "required";
  else if (!normalizeMobile(v.phone)) e.phone = "mobile";

  if (v.address.trim().length > 400) e.address = "tooLong";
  return e;
}

/** True for a real calendar date written YYYY-MM-DD (2026-02-31 is not). */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function validateStep2(v: Step2Values, primaryPhone: string, today: string): MemberFormErrors {
  const e: MemberFormErrors = {};
  const alt = v.alternatePhone.trim();
  if (alt) {
    const altNumber = normalizeMobile(alt);
    if (!altNumber) e.alternatePhone = "mobile";
    else if (altNumber === normalizeMobile(primaryPhone)) e.alternatePhone = "altSame";
  }

  const email = v.email.trim();
  if (email && (!EMAIL_RE.test(email) || email.length > 254)) e.email = "email";

  if (!v.joinDate) e.joinDate = "required";
  else if (!isRealDate(v.joinDate)) e.joinDate = "dateInvalid";
  else if (v.joinDate > today) e.joinDate = "dateFuture";

  if (v.status !== "ACTIVE" && v.status !== "INACTIVE") e.status = "status";
  return e;
}
