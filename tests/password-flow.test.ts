/**
 * The first-password flow: a password handed out by the masjid (the mobile
 * number) must be changed at the first sign-in, within 30 days; five wrong
 * passwords lock for 15 minutes; a masjid admin resets members and the
 * platform admin resets masjid admins.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import { getCurrentUser, requireStaff } from "@/lib/auth";
import { loginAction } from "@/modules/auth/actions";
import { portalLoginAction } from "@/modules/portal/auth-actions";
import { changePasswordAction } from "@/modules/auth/password-actions";
import { resetMemberPasswordAction } from "@/modules/members/actions";
import { resetMasjidAdminPasswordAction } from "@/modules/platform/actions";

const COOKIE_NAME = "masjid_session";
let sessionCookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === COOKIE_NAME && sessionCookie !== undefined) return { name, value: sessionCookie };
      if (name === "masjid_locale") return { name, value: "en" };
      return undefined;
    },
    set: () => {},
    delete: () => {},
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const DAY = 24 * 60 * 60 * 1000;
const suffix = `pw-${Date.now().toString(36)}`;
const GOOD = "my-own-password-9";

async function signIn(userId: string, masjidId: string | null, role: string, isPlatformAdmin = false) {
  sessionCookie = await new SignJWT({ userId, masjidId, role, isPlatformAdmin })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET!));
}
const signOut = () => {
  sessionCookie = undefined;
};
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

let masjidId: string;
let otherMasjidId: string;
let platformMasjidId: string;
let adminId: string;
let collectorId: string;
let otherAdminId: string;
let platformAdminId: string;
let memberId: string;
let memberUserId: string;
const memberPhone = "9111100001";
const memberEmail = `member-${suffix}@example.invalid`;

async function user(email: string, name: string, phone: string | null, password: string, extra: object = {}) {
  return (
    await prisma.user.create({
      data: { name, email, phone, passwordHash: await bcrypt.hash(password, 4), status: "ACTIVE", ...extra },
    })
  ).id;
}
async function masjid(slug: string) {
  return (
    await prisma.masjid.create({
      data: { name: slug, slug, receiptPrefix: slug.slice(0, 6).toUpperCase(), financialYearStartMonth: 4, status: "ACTIVE" },
    })
  ).id;
}
async function resetMember() {
  await prisma.user.update({
    where: { id: memberUserId },
    data: {
      passwordHash: await bcrypt.hash(memberPhone, 4),
      mustChangePassword: true,
      passwordResetAt: new Date(),
      passwordChangedAt: null,
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
}

beforeAll(async () => {
  masjidId = await masjid(`pw-a-${suffix}`);
  otherMasjidId = await masjid(`pw-b-${suffix}`);
  platformMasjidId = await masjid(`pw-p-${suffix}`);

  adminId = await user(`admin-${suffix}@example.invalid`, "Admin", "9111100010", GOOD);
  collectorId = await user(`collector-${suffix}@example.invalid`, "Collector", "9111100011", GOOD);
  otherAdminId = await user(`oadmin-${suffix}@example.invalid`, "Other Admin", "9111100012", GOOD);
  platformAdminId = await user(`plat-${suffix}@example.invalid`, "Platform", "9111100013", GOOD);
  await prisma.masjidUser.createMany({
    data: [
      { masjidId, userId: adminId, role: ROLES.ADMIN, status: "ACTIVE" },
      { masjidId, userId: collectorId, role: ROLES.COLLECTOR, status: "ACTIVE" },
      { masjidId: otherMasjidId, userId: otherAdminId, role: ROLES.ADMIN, status: "ACTIVE" },
      { masjidId: platformMasjidId, userId: platformAdminId, role: ROLES.SUPER_ADMIN, status: "ACTIVE" },
    ],
  });

  memberUserId = await user(memberEmail, "Test Member", memberPhone, memberPhone);
  memberId = (
    await prisma.member.create({
      data: { masjidId, memberNo: `PW-${suffix}`, fullName: "Test Member", phone: memberPhone, userId: memberUserId, status: "ACTIVE", joinDate: new Date() },
    })
  ).id;
  await resetMember();
});

afterAll(async () => {
  const ids = [masjidId, otherMasjidId, platformMasjidId];
  const users = [adminId, collectorId, otherAdminId, platformAdminId, memberUserId];
  await prisma.auditLog.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.member.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.masjidUser.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.masjid.deleteMany({ where: { id: { in: ids } } });
});

beforeEach(async () => {
  signOut();
  await resetMember();
});

describe("first sign-in", () => {
  it("sends a member on their first password to the change-password screen", async () => {
    const res = await portalLoginAction(undefined, form({ email: memberEmail, password: memberPhone }));
    expect(res).toEqual({ redirect: "/change-password" });
  });

  it("opens no staff action while the first password is unchanged", async () => {
    await prisma.user.update({ where: { id: adminId }, data: { mustChangePassword: true, passwordResetAt: new Date() } });
    try {
      await signIn(adminId, masjidId, ROLES.ADMIN);
      expect((await getCurrentUser())?.mustChangePassword).toBe(true);
      await expect(requireStaff()).rejects.toThrow("FORBIDDEN");
    } finally {
      await prisma.user.update({ where: { id: adminId }, data: { mustChangePassword: false, passwordResetAt: null } });
    }
  });

  it("staff login also goes to the change-password screen", async () => {
    await prisma.user.update({ where: { id: adminId }, data: { mustChangePassword: true, passwordResetAt: new Date() } });
    try {
      const res = await loginAction(undefined, form({ email: `admin-${suffix}@example.invalid`, password: GOOD }));
      expect(res).toEqual({ redirect: "/change-password" });
    } finally {
      await prisma.user.update({ where: { id: adminId }, data: { mustChangePassword: false, passwordResetAt: null } });
    }
  });
});

describe("30-day deadline", () => {
  it("locks sign-in after 30 days, and only says so after the right password", async () => {
    await prisma.user.update({ where: { id: memberUserId }, data: { passwordResetAt: new Date(Date.now() - 31 * DAY) } });

    const right = await portalLoginAction(undefined, form({ email: memberEmail, password: memberPhone }));
    expect(right?.error).toMatch(/30 days/);

    const wrong = await portalLoginAction(undefined, form({ email: memberEmail, password: "not-the-password" }));
    expect(wrong?.error).toBe("Mobile number or password is wrong.");
  });

  it("ends a session that was already open", async () => {
    await signIn(memberUserId, masjidId, ROLES.MEMBER);
    expect(await getCurrentUser()).not.toBeNull();
    await prisma.user.update({ where: { id: memberUserId }, data: { passwordResetAt: new Date(Date.now() - 31 * DAY) } });
    // React's cache() is per request; a fresh import gives a fresh lookup.
    vi.resetModules();
    const fresh = await import("@/lib/auth");
    expect(await fresh.getCurrentUser()).toBeNull();
  });

  it("never applies again once the person has set their own password", async () => {
    await prisma.user.update({
      where: { id: memberUserId },
      data: { mustChangePassword: false, passwordChangedAt: new Date(), passwordResetAt: new Date(Date.now() - 400 * DAY) },
    });
    const res = await portalLoginAction(undefined, form({ email: memberEmail, password: memberPhone }));
    expect(res).toEqual({ redirect: "/portal" });
  });
});

describe("five wrong passwords", () => {
  it("lock for 15 minutes, even for the right password", async () => {
    for (let i = 0; i < 4; i++) {
      const r = await portalLoginAction(undefined, form({ email: memberEmail, password: "wrong-wrong" }));
      expect(r?.error).toBe("Mobile number or password is wrong.");
    }
    const fifth = await portalLoginAction(undefined, form({ email: memberEmail, password: "wrong-wrong" }));
    expect(fifth?.error).toMatch(/15 minutes/);

    const right = await portalLoginAction(undefined, form({ email: memberEmail, password: memberPhone }));
    expect(right?.error).toMatch(/15 minutes/);

    // The lock ends by itself.
    await prisma.user.update({ where: { id: memberUserId }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    const after = await portalLoginAction(undefined, form({ email: memberEmail, password: memberPhone }));
    expect(after).toEqual({ redirect: "/change-password" });
  });
});

describe("changing the password", () => {
  beforeEach(async () => {
    await signIn(memberUserId, masjidId, ROLES.MEMBER);
  });

  it("does not ask for the first password again, but refuses a short one, the same one, the mobile number and a mismatch", async () => {
    const f = (o: Record<string, string>) => form({ newPassword: GOOD, confirmPassword: GOOD, ...o });
    // Right after signing in with the first password, the current password is not asked.
    expect((await changePasswordAction(undefined, f({ currentPassword: "nope-nope" })))?.error).toBeUndefined();
    await resetMember();
    expect((await changePasswordAction(undefined, f({ newPassword: "short", confirmPassword: "short" })))?.error).toMatch(/8 characters/);
    expect((await changePasswordAction(undefined, f({ newPassword: memberPhone, confirmPassword: memberPhone })))?.error).toMatch(/different|mobile/);
    expect((await changePasswordAction(undefined, f({ confirmPassword: "something-else-1" })))?.error).toMatch(/do not match/);
  });

  it("asks for the current password on a later, voluntary change", async () => {
    await prisma.user.update({ where: { id: memberUserId }, data: { mustChangePassword: false, passwordHash: await bcrypt.hash("older-password-1", 4) } });
    const res = await changePasswordAction(undefined, form({ currentPassword: "nope-nope", newPassword: GOOD, confirmPassword: GOOD }));
    expect(res?.error).toMatch(/not correct/);
    await prisma.user.update({ where: { id: memberUserId }, data: { failedLoginCount: 0, lockedUntil: null } });
    await resetMember();
  });

  it("saves the new password, lifts the requirement and records an audit entry without the password", async () => {
    const res = await changePasswordAction(undefined, form({ currentPassword: memberPhone, newPassword: GOOD, confirmPassword: GOOD }));
    expect(res).toEqual({ redirect: "/portal" });

    const row = await prisma.user.findUniqueOrThrow({ where: { id: memberUserId } });
    expect(row.mustChangePassword).toBe(false);
    expect(row.passwordChangedAt).not.toBeNull();
    expect(await bcrypt.compare(GOOD, row.passwordHash)).toBe(true);

    const audit = await prisma.auditLog.findFirst({ where: { actorUserId: memberUserId, action: "user.password_change" } });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit)).not.toContain(GOOD);

    const login = await portalLoginAction(undefined, form({ email: memberEmail, password: GOOD }));
    expect(login).toEqual({ redirect: "/portal" });
  });
});

describe("a masjid admin resets a member", () => {
  it("makes a new system password for this member, returns it once with a WhatsApp message, and the 30 days start again", async () => {
    await prisma.user.update({
      where: { id: memberUserId },
      data: { mustChangePassword: false, passwordHash: await bcrypt.hash(GOOD, 4), lockedUntil: new Date(Date.now() + DAY), failedLoginCount: 3 },
    });
    await signIn(adminId, masjidId, ROLES.ADMIN);
    const res = await resetMemberPasswordAction(memberId);
    expect(res.ok).toBe(true);
    const password = res.share!.password;
    expect(password).toMatch(/^[a-z]{4}-\d{4}$/);
    expect(res.share!.text).toContain(memberPhone);
    expect(res.share!.text).toContain(password);
    expect(res.share!.text).toContain("/portal/login");
    expect(res.share!.whatsappUrl).toBe(`https://wa.me/91${memberPhone}?text=${encodeURIComponent(res.share!.text)}`);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: memberUserId } });
    expect(await bcrypt.compare(password, row.passwordHash)).toBe(true);
    expect(await bcrypt.compare(memberPhone, row.passwordHash)).toBe(false);
    expect(row.mustChangePassword).toBe(true);
    expect(row.lockedUntil).toBeNull();
    expect(row.failedLoginCount).toBe(0);
    expect(Date.now() - row.passwordResetAt!.getTime()).toBeLessThan(60_000);

    const audit = await prisma.auditLog.findFirst({ where: { masjidId, action: "member.password_reset", entityId: memberId } });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit)).not.toContain(password);

    // Every press makes a different password.
    const again = await resetMemberPasswordAction(memberId);
    expect(again.share!.password).not.toBe(password);

    // A member locked out for missing the deadline can sign in again.
    signOut();
    const login = await portalLoginAction(undefined, form({ username: memberPhone, password: again.share!.password }));
    expect(login).toEqual({ redirect: "/change-password" });
    await resetMember();
  });

  it("is refused for a collector, for an admin of another masjid, and for staff who are also members", async () => {
    await signIn(collectorId, masjidId, ROLES.COLLECTOR);
    expect((await resetMemberPasswordAction(memberId)).error).toMatch(/not allowed/);

    await signIn(otherAdminId, otherMasjidId, ROLES.ADMIN);
    expect((await resetMemberPasswordAction(memberId)).ok).toBeUndefined();

    // Make the member's login also a staff login.
    await prisma.masjidUser.create({ data: { masjidId, userId: memberUserId, role: ROLES.COLLECTOR, status: "ACTIVE" } });
    try {
      await signIn(adminId, masjidId, ROLES.ADMIN);
      expect((await resetMemberPasswordAction(memberId)).error).toMatch(/staff/i);
    } finally {
      await prisma.masjidUser.deleteMany({ where: { userId: memberUserId } });
    }
  });

  it("makes the login for a member with a number but no login, and refuses one with no number", async () => {
    await signIn(adminId, masjidId, ROLES.ADMIN);
    const noLogin = await prisma.member.create({
      data: { masjidId, memberNo: `PW2-${suffix}`, fullName: "No Login", phone: "9111100099", status: "ACTIVE", joinDate: new Date() },
    });
    const res = await resetMemberPasswordAction(noLogin.id);
    expect(res.ok).toBe(true);
    const made = await prisma.member.findUniqueOrThrow({ where: { id: noLogin.id }, include: { user: true } });
    expect(made.user?.phone).toBe("9111100099");
    expect(await bcrypt.compare(res.share!.password, made.user!.passwordHash)).toBe(true);
    await prisma.member.update({ where: { id: noLogin.id }, data: { userId: null } });
    await prisma.user.delete({ where: { id: made.userId! } });

    await prisma.member.update({ where: { id: memberId }, data: { phone: null } });
    try {
      expect((await resetMemberPasswordAction(memberId)).error).toMatch(/mobile number/);
    } finally {
      await prisma.member.update({ where: { id: memberId }, data: { phone: memberPhone } });
    }
  });});

describe("the platform admin resets a masjid admin", () => {
  it("resets an admin of any masjid to their mobile number", async () => {
    await signIn(platformAdminId, platformMasjidId, ROLES.SUPER_ADMIN, true);
    const res = await resetMasjidAdminPasswordAction(form({ masjidId, userId: adminId }));
    expect(res?.ok).toBe(true);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: adminId } });
    expect(await bcrypt.compare("9111100010", row.passwordHash)).toBe(true);
    expect(row.mustChangePassword).toBe(true);

    const audit = await prisma.auditLog.findFirst({ where: { masjidId, action: "admin.password_reset" } });
    expect(audit?.actorUserId).toBe(platformAdminId);

    // The admin can sign in with the number, and is sent to change it.
    signOut();
    const login = await loginAction(undefined, form({ email: `admin-${suffix}@example.invalid`, password: "9111100010" }));
    expect(login).toEqual({ redirect: "/change-password" });
    await prisma.user.update({ where: { id: adminId }, data: { mustChangePassword: false, passwordResetAt: null } });
  });

  it("is not available to a masjid admin, and cannot target a collector or the caller", async () => {
    await signIn(adminId, masjidId, ROLES.ADMIN);
    await expect(resetMasjidAdminPasswordAction(form({ masjidId, userId: adminId }))).rejects.toThrow("FORBIDDEN");

    await signIn(platformAdminId, platformMasjidId, ROLES.SUPER_ADMIN, true);
    expect((await resetMasjidAdminPasswordAction(form({ masjidId, userId: collectorId })))?.error).toMatch(/not allowed/);
    expect((await resetMasjidAdminPasswordAction(form({ masjidId: platformMasjidId, userId: platformAdminId })))?.error).toMatch(/not allowed/);
    // An admin of a different masjid is not found under this masjid.
    expect((await resetMasjidAdminPasswordAction(form({ masjidId, userId: otherAdminId })))?.error).toMatch(/not allowed/);
  });
});
