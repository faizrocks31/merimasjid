"use server";

import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { LOCALE_COOKIE } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { passwordText } from "@/i18n/password";
import { logAudit } from "@/modules/audit/write";
import { afterFailedLogin, isTemporarilyLocked, validateNewPassword } from "@/lib/password-policy";

export type ChangePasswordState = { error?: string; redirect?: string } | undefined;

/**
 * Changes the signed-in person's own password. This is also the screen a
 * person is sent to until they have replaced the first password they were
 * handed (their mobile number); after that the 30-day rule never applies again.
 */
export async function changePasswordAction(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const user = await requireUser();
  const store = await cookies();
  const localeValue = store.get(LOCALE_COOKIE)?.value;
  const p = passwordText(isLocale(localeValue) ? localeValue : "hi");

  const current = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true, phone: true, failedLoginCount: true, lockedUntil: true },
  });
  if (!row) return { error: p.errGeneric };
  if (isTemporarilyLocked(row.lockedUntil)) return { error: p.errLocked };

  if (!(await verifyPassword(current, row.passwordHash))) {
    const failed = afterFailedLogin(row.failedLoginCount);
    await prisma.user.update({ where: { id: user.id }, data: failed });
    return { error: failed.lockedUntil ? p.errLocked : p.errCurrentWrong };
  }

  const problem = validateNewPassword(next, current, row.phone);
  if (problem === "short") return { error: p.errShort };
  if (problem === "same") return { error: p.errSame };
  if (problem === "phone") return { error: p.errPhone };
  if (next !== confirm) return { error: p.errMismatch };

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(next),
      mustChangePassword: false,
      passwordChangedAt: new Date(),
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
  // The password itself is never logged.
  await logAudit({
    masjidId: user.masjidId,
    actorUserId: user.id,
    action: "user.password_change",
    entityType: "User",
    entityId: user.id,
  });

  const redirect =
    user.isPlatformAdmin ? "/platform" : user.role === ROLES.MEMBER ? "/portal" : "/dashboard";
  return { redirect };
}
