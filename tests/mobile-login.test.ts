/**
 * Login by mobile number, for every role. The password works exactly as
 * before; an email still signs in for those who have one; too many failures
 * from one address are blocked; a member with only a mobile number gets a
 * login; one number in two masjids is one login.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import { THROTTLE_MAX_FAILURES } from "@/lib/login";
import { loginAction } from "@/modules/auth/actions";
import { portalLoginAction } from "@/modules/portal/auth-actions";
import { createMemberAction, updateMemberAction } from "@/modules/members/actions";

const COOKIE_NAME = "masjid_session";
let sessionCookie: string | undefined;
let clientIp: string | undefined;
let flash: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === COOKIE_NAME && sessionCookie !== undefined) return { name, value: sessionCookie };
      if (name === "masjid_locale") return { name, value: "en" };
      return undefined;
    },
    set: (name: string, value: string) => {
      if (name === "masjid_new_login") flash = value;
    },
    delete: () => {},
  }),
  headers: async () => new Headers(clientIp ? { "x-forwarded-for": `${clientIp}, 10.0.0.1` } : {}),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT:${path}`), { digest: `NEXT_REDIRECT;${path}` });
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const suffix = `ml-${Date.now().toString(36)}`;
const PW = "my-own-password-9";
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const login = (username: string, password = PW) => loginAction(undefined, form({ username, password }));

let masjidA: string;
let masjidB: string;
let platformMasjid: string;
const users: string[] = [];
let adminA: string;
let adminB: string;

async function mkUser(phone: string | null, email: string | null, extra: object = {}) {
  const id = (await prisma.user.create({ data: { name: "U", phone, email, passwordHash: await bcrypt.hash(PW, 4), ...extra } })).id;
  users.push(id);
  return id;
}
async function signIn(userId: string, masjidId: string) {
  sessionCookie = await new SignJWT({ userId, masjidId, role: ROLES.ADMIN, isPlatformAdmin: false })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET!));
}
let n = 0;
async function createMember(o: Record<string, string>) {
  try {
    return { state: await createMemberAction(undefined, form({ fullName: "Test Member", status: "ACTIVE", idempotencyKey: `${suffix}-${++n}-key`, ...o })) };
  } catch (e) {
    const m = String((e as Error).message).match(/^NEXT_REDIRECT:\/members\/(.+)$/);
    if (m) return { id: m[1] };
    throw e;
  }
}

beforeAll(async () => {
  const mk = async (slug: string) =>
    (await prisma.masjid.create({ data: { name: slug, slug, receiptPrefix: slug.slice(-6).toUpperCase(), financialYearStartMonth: 4, status: "ACTIVE" } })).id;
  masjidA = await mk(`a-${suffix}`);
  masjidB = await mk(`b-${suffix}`);
  platformMasjid = await mk(`p-${suffix}`);

  adminA = await mkUser("9444400001", null); // mobile only, no email
  adminB = await mkUser("+919444400002", `adm-b-${suffix}@example.invalid`); // older "+91" form
  const platform = await mkUser("9444400003", `plat-${suffix}@example.invalid`);
  const collector = await mkUser("9444400004", null);
  await prisma.masjidUser.createMany({
    data: [
      { masjidId: masjidA, userId: adminA, role: ROLES.ADMIN, status: "ACTIVE" },
      { masjidId: masjidB, userId: adminB, role: ROLES.ADMIN, status: "ACTIVE" },
      { masjidId: platformMasjid, userId: platform, role: ROLES.SUPER_ADMIN, status: "ACTIVE" },
      { masjidId: masjidA, userId: collector, role: ROLES.COLLECTOR, status: "ACTIVE" },
    ],
  });
  const member = await mkUser("9444400005", null);
  await prisma.member.create({ data: { masjidId: masjidA, memberNo: `M-${suffix}`, fullName: "Member", phone: "9444400005", userId: member, status: "ACTIVE" } });
});

afterAll(async () => {
  const ids = [masjidA, masjidB, platformMasjid];
  const memberUsers = (await prisma.member.findMany({ where: { masjidId: { in: ids } }, select: { userId: true } })).map((m) => m.userId).filter((x): x is string => !!x);
  await prisma.auditLog.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.member.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.masjidUser.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: [...users, ...memberUsers] } } });
  await prisma.masjid.deleteMany({ where: { id: { in: ids } } });
  await prisma.loginThrottle.deleteMany({});
});

describe("sign in with the mobile number", () => {
  it("platform admin goes to /platform", async () => {
    expect(await login("9444400003")).toEqual({ redirect: "/platform" });
  });
  it("masjid admin with no email signs in, number typed with +91 and spaces", async () => {
    expect(await login("+91 94444 00001")).toEqual({ redirect: "/dashboard" });
  });
  it("a login still stored as +91… is found by its 10 digits", async () => {
    expect(await login("9444400002")).toEqual({ redirect: "/dashboard" });
  });
  it("staff (collector) signs in", async () => {
    expect(await login("09444400004")).toEqual({ redirect: "/dashboard" });
  });
  it("member signs in on the portal", async () => {
    expect(await portalLoginAction(undefined, form({ username: "9444400005", password: PW }))).toEqual({ redirect: "/portal" });
  });
  it("email still works as a second way in", async () => {
    expect(await login(`PLAT-${suffix}@example.invalid`)).toEqual({ redirect: "/platform" });
  });
  it("older forms that post `email` keep working", async () => {
    expect(await loginAction(undefined, form({ email: "9444400003", password: PW }))).toEqual({ redirect: "/platform" });
  });
  it("wrong password and unknown number give the same answer", async () => {
    const wrong = await login("9444400003", "nope-nope-1");
    const unknown = await login("9444499999");
    expect(wrong?.error).toBeTruthy();
    expect(unknown?.error).toBe(wrong?.error);
    await prisma.user.updateMany({ where: { id: { in: users } }, data: { failedLoginCount: 0, lockedUntil: null } });
  });
  it("text that is neither a number nor an email is refused without a lookup", async () => {
    expect((await login("12345"))?.error).toMatch(/10-digit/);
  });
});

describe("rate limit per address", () => {
  it(`blocks an address after ${THROTTLE_MAX_FAILURES} failures, even with the right password`, async () => {
    clientIp = "203.0.113.7";
    for (let i = 0; i < THROTTLE_MAX_FAILURES; i++) await login(`94445${String(i).padStart(5, "0")}`);
    expect((await login("9444400003"))?.error).toMatch(/Too many/);
    clientIp = "203.0.113.8"; // another address is not affected
    expect(await login("9444400003")).toEqual({ redirect: "/platform" });
    clientIp = undefined;
  });
});

describe("members get a login from their mobile number", () => {
  it("a member added with only a mobile number gets a login with its own system password", async () => {
    await signIn(adminA, masjidA);
    const r = await createMember({ phone: "9444400010" });
    const m = await prisma.member.findUnique({ where: { id: r.id! }, include: { user: true } });
    expect(m?.user?.phone).toBe("9444400010");
    expect(m?.user?.email).toBeNull();
    expect(m?.user?.mustChangePassword).toBe(true);
    // Not the mobile number: a password made for this member only, shown once to the admin.
    expect(await bcrypt.compare("9444400010", m!.user!.passwordHash)).toBe(false);
    expect(flash).toBeTruthy();
  });

  it("a member added without a mobile number gets no login", async () => {
    await signIn(adminA, masjidA);
    const r = await createMember({});
    const m = await prisma.member.findUnique({ where: { id: r.id! } });
    expect(m?.userId).toBeNull();
  });

  it("the same number in a second masjid shares the one login", async () => {
    await signIn(adminB, masjidB);
    const r = await createMember({ phone: "+91 94444 00010" });
    const m = await prisma.member.findUnique({ where: { id: r.id! } });
    const first = await prisma.member.findFirst({ where: { masjidId: masjidA, phone: "9444400010" } });
    expect(m?.userId).toBe(first?.userId);
    expect(await prisma.user.count({ where: { phone: "9444400010" } })).toBe(1);
  });

  it("a new number on a member's own login moves the login number too", async () => {
    await signIn(adminA, masjidA);
    const r = await createMember({ phone: "9444400020" });
    const res = await updateMemberAction(undefined, form({ memberId: r.id!, fullName: "Test Member", status: "ACTIVE", idempotencyKey: `${suffix}-u-key`, phone: "9444400021" })).catch((e: Error) => e.message);
    expect(String(res)).toMatch(/NEXT_REDIRECT/);
    const m = await prisma.member.findUnique({ where: { id: r.id! }, include: { user: true } });
    expect(m?.user?.phone).toBe("9444400021");
  });

  it("a member's new number that is someone else's login is refused", async () => {
    await signIn(adminA, masjidA);
    const r = await createMember({ phone: "9444400030" });
    const res = await updateMemberAction(undefined, form({ memberId: r.id!, fullName: "Test Member", status: "ACTIVE", idempotencyKey: `${suffix}-u2-key`, phone: "9444400003" }));
    expect(res?.fieldErrors?.phone).toMatch(/another login/);
  });
});
