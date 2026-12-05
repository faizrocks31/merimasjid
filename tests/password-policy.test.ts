import { describe, expect, it } from "vitest";
import {
  FIRST_PASSWORD_DAYS,
  afterFailedLogin,
  daysLeftToChange,
  firstPasswordDeadline,
  isFirstPasswordExpired,
  isTemporarilyLocked,
  passwordStatus,
  validateNewPassword,
} from "@/lib/password-policy";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-05T10:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);

describe("first password deadline", () => {
  it("is 30 days after the password was handed out", () => {
    const d = firstPasswordDeadline({ mustChangePassword: true, passwordResetAt: daysAgo(0) });
    expect(d!.getTime() - now.getTime()).toBe(FIRST_PASSWORD_DAYS * DAY);
  });

  it("does not apply once the person has set their own password", () => {
    const u = { mustChangePassword: false, passwordResetAt: daysAgo(400) };
    expect(firstPasswordDeadline(u)).toBeNull();
    expect(isFirstPasswordExpired(u, now)).toBe(false);
    expect(daysLeftToChange(u, now)).toBeNull();
  });

  it("is not expired on day 30 and expired after it", () => {
    expect(isFirstPasswordExpired({ mustChangePassword: true, passwordResetAt: daysAgo(29) }, now)).toBe(false);
    expect(isFirstPasswordExpired({ mustChangePassword: true, passwordResetAt: daysAgo(30) }, now)).toBe(false);
    expect(isFirstPasswordExpired({ mustChangePassword: true, passwordResetAt: daysAgo(31) }, now)).toBe(true);
  });

  it("counts the days that are left", () => {
    expect(daysLeftToChange({ mustChangePassword: true, passwordResetAt: daysAgo(25) }, now)).toBe(5);
    expect(daysLeftToChange({ mustChangePassword: true, passwordResetAt: daysAgo(40) }, now)).toBe(0);
  });
});

describe("wrong-password lock", () => {
  it("locks for 15 minutes on the 5th wrong attempt", () => {
    let count = 0;
    for (let i = 1; i <= 4; i++) {
      const r = afterFailedLogin(count, now);
      expect(r.lockedUntil).toBeNull();
      count = r.failedLoginCount;
    }
    expect(count).toBe(4);
    const fifth = afterFailedLogin(count, now);
    expect(fifth.lockedUntil!.getTime() - now.getTime()).toBe(15 * 60 * 1000);
    expect(fifth.failedLoginCount).toBe(0);
  });

  it("is locked only until the time passes", () => {
    const until = new Date(now.getTime() + 60 * 1000);
    expect(isTemporarilyLocked(until, now)).toBe(true);
    expect(isTemporarilyLocked(until, new Date(now.getTime() + 61 * 1000))).toBe(false);
    expect(isTemporarilyLocked(null, now)).toBe(false);
  });
});

describe("new password rules", () => {
  it("rejects short, unchanged and mobile-number passwords", () => {
    expect(validateNewPassword("abc12", "old-password", null)).toBe("short");
    expect(validateNewPassword("same-password", "same-password", null)).toBe("same");
    expect(validateNewPassword("9876543210", "x", "9876543210")).toBe("phone");
    expect(validateNewPassword("good-password-1", "9876543210", "9876543210")).toBeNull();
  });
});

describe("password status shown to admins", () => {
  it("reports locked, not changed and set", () => {
    expect(passwordStatus({ mustChangePassword: true, passwordResetAt: daysAgo(31), lockedUntil: null }, now)).toBe("locked");
    expect(passwordStatus({ mustChangePassword: false, passwordResetAt: null, lockedUntil: new Date(now.getTime() + 1000) }, now)).toBe("locked");
    expect(passwordStatus({ mustChangePassword: true, passwordResetAt: daysAgo(3), lockedUntil: null }, now)).toBe("notChanged");
    expect(passwordStatus({ mustChangePassword: false, passwordResetAt: null, lockedUntil: null }, now)).toBe("changed");
  });
});
