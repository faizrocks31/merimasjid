/**
 * Mobile numbers: one 10-digit format everywhere, and inside one masjid a
 * number (primary or alternate) belongs to one member only. Another masjid may
 * hold the same number.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import { normalizeMobile } from "@/lib/phone";
import { findMemberNumberClash } from "@/lib/member-numbers";
import { createMemberAction, updateMemberAction } from "@/modules/members/actions";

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
    // Like Next's own redirect error: it carries a digest, so actions rethrow it.
    throw Object.assign(new Error(`NEXT_REDIRECT:${path}`), { digest: `NEXT_REDIRECT;${path}` });
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

describe("normalizeMobile", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["+919876543210", "9876543210"],
    ["+91 98765-43210", "9876543210"],
    ["919876543210", "9876543210"],
    ["09876543210", "9876543210"],
    [" (98765) 43210 ", "9876543210"],
  ])("%s -> %s", (raw, want) => expect(normalizeMobile(raw)).toBe(want));

  it.each(["", "12345", "5876543210", "+449876543210", "98765432100", "abcdefghij", null, undefined])(
    "rejects %s",
    (raw) => expect(normalizeMobile(raw as string)).toBeNull(),
  );
});

const suffix = `mob-${Date.now().toString(36)}`;
let masjidA: string;
let masjidB: string;
let adminA: string;
let adminB: string;
let firstMemberId: string;

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
async function signIn(userId: string, masjidId: string) {
  sessionCookie = await new SignJWT({ userId, masjidId, role: ROLES.ADMIN, isPlatformAdmin: false })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET!));
}
let n = 0;
const memberForm = (o: Record<string, string>) =>
  form({ fullName: "Test Member", status: "ACTIVE", idempotencyKey: `${suffix}-${++n}-key`, ...o });

async function create(o: Record<string, string>) {
  try {
    return { state: await createMemberAction(undefined, memberForm(o)) };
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
  const mkUser = async (tag: string) =>
    (await prisma.user.create({ data: { name: "Admin", email: `${tag}-${suffix}@example.invalid`, passwordHash: await bcrypt.hash("x-password-1", 4) } })).id;
  adminA = await mkUser("adm-a");
  adminB = await mkUser("adm-b");
  await prisma.masjidUser.createMany({
    data: [
      { masjidId: masjidA, userId: adminA, role: ROLES.ADMIN, status: "ACTIVE" },
      { masjidId: masjidB, userId: adminB, role: ROLES.ADMIN, status: "ACTIVE" },
    ],
  });
  // An older row still in the "+91" form must count as the same number.
  firstMemberId = (
    await prisma.member.create({
      data: { masjidId: masjidA, memberNo: `M-${suffix}`, fullName: "First Member", phone: "+919222200001", alternatePhone: "9222200002", status: "ACTIVE" },
    })
  ).id;
});

afterAll(async () => {
  const ids = [masjidA, masjidB];
  await prisma.auditLog.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.member.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.masjidUser.deleteMany({ where: { masjidId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: [adminA, adminB] } } });
  await prisma.masjid.deleteMany({ where: { id: { in: ids } } });
});

describe("one number, one member inside a masjid", () => {
  it("refuses another member's primary number as primary (even stored as +91)", async () => {
    await signIn(adminA, masjidA);
    const r = await create({ phone: "92222 00001" });
    expect(r.state?.fieldErrors?.phone).toMatch(/First Member/);
  });

  it("refuses another member's alternate number as primary", async () => {
    await signIn(adminA, masjidA);
    const r = await create({ phone: "9222200002" });
    expect(r.state?.fieldErrors?.phone).toMatch(/already saved/);
  });

  it("refuses another member's primary number as alternate", async () => {
    await signIn(adminA, masjidA);
    const r = await create({ phone: "9222200009", alternatePhone: "+91 9222200001" });
    expect(r.state?.fieldErrors?.alternatePhone).toMatch(/already saved/);
  });

  it("refuses the same number as primary and alternate", async () => {
    await signIn(adminA, masjidA);
    const r = await create({ phone: "9222200008", alternatePhone: "9222200008" });
    expect(r.state?.fieldErrors?.alternatePhone).toMatch(/cannot be the same/);
  });

  it("allows the same number in another masjid, and stores 10 digits", async () => {
    await signIn(adminB, masjidB);
    const r = await create({ phone: "+91 92222-00001" });
    expect(r.id).toBeTruthy();
    const saved = await prisma.member.findUnique({ where: { id: r.id! } });
    expect(saved?.phone).toBe("9222200001");
  });

  it("lets a member keep their own numbers on edit, but not take another's", async () => {
    await signIn(adminA, masjidA);
    const own = await updateMemberAction(
      undefined,
      form({ memberId: firstMemberId, fullName: "First Member", status: "ACTIVE", idempotencyKey: `${suffix}-edit-key`, phone: "9222200001", alternatePhone: "9222200002" }),
    ).catch((e: Error) => e.message);
    expect(String(own)).toMatch(/NEXT_REDIRECT/);
    const saved = await prisma.member.findUnique({ where: { id: firstMemberId } });
    expect(saved?.phone).toBe("9222200001");

    const created = await create({ phone: "9222200005" });
    expect(created.id).toBeTruthy();
    const taken = await updateMemberAction(
      undefined,
      form({ memberId: created.id!, fullName: "Test Member", status: "ACTIVE", idempotencyKey: `${suffix}-edit2-key`, phone: "9222200005", alternatePhone: "9222200002" }),
    );
    expect(taken?.fieldErrors?.alternatePhone).toMatch(/First Member/);
  });

  it("findMemberNumberClash reports nothing for a fresh number", async () => {
    expect(await findMemberNumberClash(prisma, masjidA, { phone: "9333300001" })).toBeNull();
  });
});
