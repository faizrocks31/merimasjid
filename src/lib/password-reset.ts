import "server-only";
import { hashPassword } from "@/lib/auth";
import type { prisma } from "@/lib/db";
import { generateFirstPassword } from "@/lib/first-password";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Puts a person back on their first password, which is their mobile number.
 * They must replace it at the next sign-in, within 30 days, and any lock from
 * a missed deadline or wrong attempts is cleared. The password is never
 * returned or logged.
 */
export async function resetToMobilePassword(tx: Tx, userId: string, phoneDigits: string): Promise<void> {
  await tx.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hashPassword(phoneDigits),
      mustChangePassword: true,
      passwordResetAt: new Date(),
      passwordChangedAt: null,
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
}

/**
 * Gives a member a new first password made by the system (different for
 * every member, see first-password.ts) and returns it once, so the admin can
 * send it on WhatsApp. As with the mobile-number reset, it must be replaced
 * at the next sign-in within 30 days, and any lock is cleared.
 */
export async function resetToGeneratedPassword(tx: Tx, userId: string): Promise<string> {
  const password = generateFirstPassword();
  await tx.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
      passwordResetAt: new Date(),
      passwordChangedAt: null,
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
  return password;
}
