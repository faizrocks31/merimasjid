/**
 * First-password policy, kept free of I/O so it can be tested on its own.
 *
 * A masjid hands out a first password (the person's mobile number). That
 * person must replace it at the first sign-in. If they have not done so within
 * FIRST_PASSWORD_DAYS the account is locked until a masjid admin resets it.
 * Once a person has set their own password the 30-day rule never applies again.
 */
export const FIRST_PASSWORD_DAYS = 30;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
export const MIN_PASSWORD_LENGTH = 8;

const DAY_MS = 24 * 60 * 60 * 1000;

export type PasswordState = {
  mustChangePassword: boolean;
  passwordResetAt: Date | null;
};

/** The moment a handed-out password stops working, or null if it never does. */
export function firstPasswordDeadline(u: PasswordState): Date | null {
  if (!u.mustChangePassword || !u.passwordResetAt) return null;
  return new Date(u.passwordResetAt.getTime() + FIRST_PASSWORD_DAYS * DAY_MS);
}

export function isFirstPasswordExpired(u: PasswordState, now: Date = new Date()): boolean {
  const deadline = firstPasswordDeadline(u);
  return deadline !== null && now.getTime() > deadline.getTime();
}

/** Whole days left to change the password; 0 once expired, null if not applicable. */
export function daysLeftToChange(u: PasswordState, now: Date = new Date()): number | null {
  const deadline = firstPasswordDeadline(u);
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline.getTime() - now.getTime()) / DAY_MS));
}

/** Where a failed attempt leaves the counter and the lock. */
export function afterFailedLogin(
  failedLoginCount: number,
  now: Date = new Date(),
): { failedLoginCount: number; lockedUntil: Date | null } {
  const count = failedLoginCount + 1;
  if (count >= MAX_FAILED_LOGINS) {
    return { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60 * 1000) };
  }
  return { failedLoginCount: count, lockedUntil: null };
}

export function isTemporarilyLocked(lockedUntil: Date | null, now: Date = new Date()): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > now.getTime();
}

/** A new password may not be the old one or the mobile number it replaces. */
export function validateNewPassword(
  next: string,
  current: string,
  phone: string | null,
): "short" | "same" | "phone" | null {
  if (next.length < MIN_PASSWORD_LENGTH) return "short";
  if (next === current) return "same";
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits && next.replace(/\D/g, "") === digits && /^\d+$/.test(next)) return "phone";
  return null;
}

export type PasswordStatus = "locked" | "notChanged" | "changed";

/** What an admin sees next to a person: locked, still on the first password, or set. */
export function passwordStatus(
  u: PasswordState & { lockedUntil: Date | null },
  now: Date = new Date(),
): PasswordStatus {
  if (isFirstPasswordExpired(u, now) || isTemporarilyLocked(u.lockedUntil, now)) return "locked";
  if (u.mustChangePassword) return "notChanged";
  return "changed";
}
