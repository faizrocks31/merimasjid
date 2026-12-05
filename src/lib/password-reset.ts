import "server-only";
import { hashPassword } from "@/lib/auth";
import type { prisma } from "@/lib/db";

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
