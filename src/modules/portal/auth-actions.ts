"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { createSession, destroySession } from "@/lib/auth";
import { checkLogin, isThrottled, loginIdFrom, loginWhere, recordFailedLogin } from "@/lib/login";
import { mobileText } from "@/i18n/mobile";
import { passwordText } from "@/i18n/password";
import { isLocale } from "@/i18n/config";
import { loginSchema } from "@/lib/validation";
import { ROLES } from "@/lib/constants";
import { LOCALE_COOKIE } from "@/i18n";

export type PortalLoginState = { error?: string; redirect?: string } | undefined;

/**
 * Member portal login action.
 * Authenticates a member via their linked User account (email/password).
 * Only works for users who have a Member profile linked (memberProfiles.length > 0).
 */
export async function portalLoginAction(_prev: PortalLoginState, formData: FormData): Promise<PortalLoginState> {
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
      memberProfiles: { include: { masjid: true } },
    },
    take: 2,
  });
  const user = matches.length === 1 ? matches[0] : null;

  const check = await checkLogin(user, password);
  if (!check.ok) {
    if (check.reason !== "expired") await recordFailedLogin();
    if (check.reason === "locked") return { error: p.errLocked };
    if (check.reason === "expired") return { error: p.loginExpired };
    return { error: p.loginInvalid };
  }
  if (!user) return { error: p.loginInvalid };

  // Must have a member profile to access the portal
  if (user.memberProfiles.length === 0) {
    return { error: "This account does not have member portal access. Please contact your masjid admin." };
  }

  // Set default locale cookie to Hindi if not already set
  if (!cookieStore.get(LOCALE_COOKIE)?.value) {
    cookieStore.set(LOCALE_COOKIE, "hi", {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  // Only ACTIVE memberships are eligible
  const activeMemberships = user.memberships.filter((m) => m.status === "ACTIVE");
  const membership =
    activeMemberships.find((m) => m.masjid.status === "ACTIVE") ?? activeMemberships[0] ?? null;

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  const isPlatformAdmin = activeMemberships.some((m) => m.role === ROLES.SUPER_ADMIN);

  // Use the first member profile's masjid for the session
  const primaryMember = user.memberProfiles[0];

  await createSession({
    userId: user.id,
    masjidId: primaryMember.masjidId,
    role: ROLES.MEMBER,
    isPlatformAdmin,
  });

  // A handed-out first password must be replaced before anything else opens.
  if (user.mustChangePassword) return { redirect: "/change-password" };

  // Redirect to member portal home
  return { redirect: "/portal" };
}

/**
 * Member portal logout action.
 */
export async function portalLogoutAction(): Promise<void> {
  await destroySession();
  redirect("/portal/login");
}