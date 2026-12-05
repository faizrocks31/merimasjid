/**
 * One mobile number is one login. A person who is a member in two masjids, or
 * staff in one and member in another, switches between them after signing in.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import { getCurrentUser } from "@/lib/auth";
import { loginAction } from "@/modules/auth/actions";
import { portalLoginAction } from "@/modules/portal/auth-actions";
import { switchPlaceAction } from "@/modules/auth/switch-actions";

const COOKIE_NAME = "masjid_session";
let sessionCookie: string | undefined;

vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === COOKIE_NAME && sessionCookie !== undefined) return { name, value: sessionCookie };
      if (name === "masjid_locale") return { name, value: "en" };
      return undefined;
    },
    set: (name: string, value: string) => {
      if (name === COOKIE_NAME) sessionCookie = value;
    },
    delete: () => {},
  }),
  headers: async () => new Headers(),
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

const suffix = `sw-${Date.now().toString(36)}`;
const PW = "my-own-password-9";
const PHONE = "9555500001";
let masjidA: string;
let masjidB: string;
let masjidC: string;
let userId: string;

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const redirectOf = (p: Promise<unknown>) => p.then(() => "no redirect", (e: Error) => e.message.replace("NEXT_REDIRECT:", ""));

beforeAll(async () => {
  const mk = async (slug: string) =>
    (await prisma.masjid.create({ data: { name: `Masjid ${slug}`, slug, receiptPrefix: slug.slice(-6).toUpperCase(), financialYearStartMonth: 4, status: "ACTIVE" } })).id;
  masjidA = await mk(`a-${suffix}`);
  masjidB = await mk(`b-${suffix}`);
  masjidC = await mk(`c-${suffix}`);
  userId = (await prisma.user.create({ data: { name: "Shared Person", phone: PHONE, passwordHash: await bcrypt.hash(PW, 4) } })).id;
  await prisma.member.createMany({
    data: [
      { masjidId: masjidA, memberNo: `A-${suffix}`, fullName: "Shared Person", phone: PHONE, userId, status: "ACTIVE" },
      { masjidId: masjidB, memberNo: `B-${suffix}`, fullName: "Shared Person", phone: PHONE, userId, status: "ACTIVE" },
    ],
  });
});

afterAll(async () => {
  const ids = [masjidA, masjidB, masjidC];
  await prisma.member.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.masjidUser.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.masjid.deleteMany({ where: { id: { in: ids } } });
});

describe("member of two masjids", () => {
  it("signs in once and sees both masjids as places", async () => {
    sessionCookie = undefined;
    expect(await portalLoginAction(undefined, form({ username: PHONE, password: PW }))).toEqual({ redirect: "/portal" });
    const me = await getCurrentUser();
    expect(me?.role).toBe(ROLES.MEMBER);
    expect(me?.masjidId).toBe(masjidA);
    expect(me?.places.map((p) => p.masjidId).sort()).toEqual([masjidA, masjidB].sort());
  });

  it("switches to the second masjid", async () => {
    expect(await redirectOf(switchPlaceAction(form({ masjidId: masjidB, role: ROLES.MEMBER })))).toBe("/portal");
    const me = await getCurrentUser();
    expect(me?.masjidId).toBe(masjidB);
    expect(me?.masjid?.name).toBe(`Masjid b-${suffix}`);
    expect(me?.memberId).toBeTruthy();
  });

  it("cannot switch to a masjid it does not belong to", async () => {
    await redirectOf(switchPlaceAction(form({ masjidId: masjidC, role: ROLES.ADMIN })));
    expect((await getCurrentUser())?.masjidId).toBe(masjidB);
  });
});

describe("staff in one masjid, member in another", () => {
  it("staff login opens the dashboard, and the member view is one switch away", async () => {
    await prisma.masjidUser.create({ data: { masjidId: masjidC, userId, role: ROLES.COLLECTOR, status: "ACTIVE" } });
    sessionCookie = undefined;
    expect(await loginAction(undefined, form({ username: PHONE, password: PW }))).toEqual({ redirect: "/dashboard" });
    let me = await getCurrentUser();
    expect(me?.role).toBe(ROLES.COLLECTOR);
    expect(me?.masjidId).toBe(masjidC);
    expect(me?.places).toHaveLength(3);

    expect(await redirectOf(switchPlaceAction(form({ masjidId: masjidA, role: ROLES.MEMBER })))).toBe("/portal");
    me = await getCurrentUser();
    expect(me?.role).toBe(ROLES.MEMBER);
    expect(me?.masjidId).toBe(masjidA);

    expect(await redirectOf(switchPlaceAction(form({ masjidId: masjidC, role: ROLES.COLLECTOR })))).toBe("/dashboard");
    expect((await getCurrentUser())?.role).toBe(ROLES.COLLECTOR);
  });

  it("a removed staff role is no longer a place", async () => {
    await prisma.masjidUser.updateMany({ where: { masjidId: masjidC, userId }, data: { status: "INACTIVE" } });
    const me = await getCurrentUser();
    expect(me?.places.some((p) => p.masjidId === masjidC)).toBe(false);
    expect(me?.role).toBe(ROLES.MEMBER);
  });
});
