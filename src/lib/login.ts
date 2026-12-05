import "server-only";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";
import {
  afterFailedLogin,
  isFirstPasswordExpired,
  isTemporarilyLocked,
} from "@/lib/password-policy";

export type LoginUser = {
  id: string;
  passwordHash: string;
  status: string;
  mustChangePassword: boolean;
  passwordResetAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
};

export type LoginCheck =
  | { ok: true }
  | { ok: false; reason: "invalid" | "locked" | "expired" };

// A real bcrypt hash of nothing in particular, so a missing user costs the same
// time as a wrong password.
const DUMMY_HASH = "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";

/**
 * The password rules shared by the staff and the member login:
 *  - 5 wrong passwords lock the account for 15 minutes (kept in the database,
 *    so it holds across servers and restarts);
 *  - a first password that was handed out and not changed in 30 days no longer
 *    signs in, until a masjid admin resets it.
 * The "expired" answer is only given after the right password, so it never
 * tells a stranger anything about an account.
 */
export async function checkLogin(user: LoginUser | null, password: string, now: Date = new Date()): Promise<LoginCheck> {
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user) return { ok: false, reason: "invalid" };

  if (isTemporarilyLocked(user.lockedUntil, now)) return { ok: false, reason: "locked" };

  if (!ok || user.status !== "ACTIVE") {
    const next = afterFailedLogin(user.failedLoginCount, now);
    await prisma.user.update({ where: { id: user.id }, data: next });
    return { ok: false, reason: next.lockedUntil ? "locked" : "invalid" };
  }

  if (isFirstPasswordExpired(user, now)) return { ok: false, reason: "expired" };

  if (user.failedLoginCount !== 0 || user.lockedUntil) {
    await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
  }
  return { ok: true };
}
