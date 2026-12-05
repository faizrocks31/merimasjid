"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { createSession, destroySession } from "@/lib/auth";
import { checkLogin, isThrottled, loginIdFrom, loginWhere, recordFailedLogin } from "@/lib/login";
import { mobileText } from "@/i18n/mobile";
import { passwordText } from "@/i18n/password";
import { loginSchema } from "@/lib/validation";
import { ROLES } from "@/lib/constants";
import { LOCALE_COOKIE, translate } from "@/i18n";
import { isLocale } from "@/i18n/config";

export type LoginState = { error?: string; redirect?: string } | undefined;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const cookieStore = await cookies();
  const localeValue = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(localeValue) ? localeValue : "hi";
  const p = passwordText(locale);
  const m = mobileText(locale);

  const parsed = loginSchema.safeParse({ username: loginIdFrom(formData), password: formData.get("password") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? p.loginInvalid };
  }
  const { username, password } = parsed.data;

  // Too many failures from this address: stop before looking anything up.
  if (await isThrottled()) return { error: m.errTooMany };

  // The mobile number is the login; an email still works for those who have one.
  const where = loginWhere(username);
  if (!where) return { error: m.errLoginId };

  const matches = await prisma.user.findMany({
    where,
    include: {
      memberships: { include: { masjid: true } },
      memberProfiles: true,
    },
    take: 2,
  });
  const user = matches.length === 1 ? matches[0] : null;

  const check = await checkLogin(user, password);
  if (!check.ok) {
    if (check.reason !== "expired") await recordFailedLogin();
    if (check.reason === "locked") return { error: p.errLocked };
    if (check.reason === "expired") {
      return { error: user && user.memberships.length > 0 ? p.loginExpiredAdmin : p.loginExpired };
    }
    return { error: p.loginInvalid };
  }
  if (!user) return { error: p.loginInvalid };

  // Set default locale cookie to Hindi if not already set
  if (!cookieStore.get(LOCALE_COOKIE)?.value) {
    cookieStore.set(LOCALE_COOKIE, "hi", {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  // Only ACTIVE memberships are eligible — deactivated memberships are never
  // used for role/masjid resolution, so removing staff access takes effect on
  // the very next request.
  // A deleted masjid's memberships are never eligible either.
  const activeMemberships = user.memberships.filter((m) => m.status === "ACTIVE" && m.masjid.deletedAt === null);
  if (activeMemberships.length === 0 && user.memberProfiles.length === 0 && user.memberships.some((m) => m.masjid.deletedAt !== null)) {
    // Say why, instead of signing them in to a session every page then rejects.
    return { error: translate(isLocale(localeValue) ? localeValue : "hi", "masjidClosedLogin") };
  }
  const membership =
    activeMemberships.find((m) => m.masjid.status === "ACTIVE") ?? activeMemberships[0] ?? null;

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  const isPlatformAdmin = activeMemberships.some((m) => m.role === ROLES.SUPER_ADMIN);
  const isMemberOnly = !membership && user.memberProfiles.length > 0;

  await createSession({
    userId: user.id,
    masjidId: membership?.masjidId ?? user.memberProfiles[0]?.masjidId ?? null,
    role: (membership?.role as typeof ROLES.ADMIN) ?? ROLES.MEMBER,
    isPlatformAdmin,
  });

  // A platform super admin has no masjid-scoped work; send them to the tenant
  // management screen instead of an operational dashboard.
  // A handed-out first password must be replaced before anything else opens.
  if (user.mustChangePassword) return { redirect: "/change-password" };

  const redirectTo = isPlatformAdmin ? "/platform" : isMemberOnly ? "/portal" : "/dashboard";

  return { redirect: redirectTo };
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}
