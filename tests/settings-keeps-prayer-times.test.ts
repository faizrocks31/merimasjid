/**
 * Regression: saving the masjid profile (Settings > Masjid tab) wiped every
 * prayer time.
 *
 * The profile form does not send the prayer-time fields (they have their own
 * tab and action), but `updateSettingsAction` wrote `fajrTime: null`, … for
 * each missing field. After any profile save the masjid had no prayer times,
 * so the member portal hid its prayer card ("namaz time show nahi ho raha").
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { prisma } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import { updatePrayerTimesAction, updateSettingsAction } from "@/modules/settings/actions";

const COOKIE_NAME = "masjid_session";
let cookieValue: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === COOKIE_NAME && cookieValue ? { name, value: cookieValue } : undefined),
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

const TIMES = {
  fajrTime: "05:15",
  sunriseTime: "06:35",
  dhuhrTime: "13:15",
  asrTime: "16:30",
  maghribTime: "17:55",
  ishaTime: "19:30",
  jummahTime: "13:30",
};
const updatedAt = new Date("2026-12-01T10:00:00Z");

let masjidId = "";
let userId = "";

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

beforeAll(async () => {
  const suffix = `pt-${Date.now().toString(36)}`;
  const masjid = await prisma.masjid.create({
    data: {
      name: "Prayer Times Masjid",
      slug: `prayer-${suffix}`,
      receiptPrefix: "PRAY",
      financialYearStartMonth: 4,
      status: "ACTIVE",
      ...TIMES,
      prayerTimesUpdatedAt: updatedAt,
    },
  });
  masjidId = masjid.id;
  const user = await prisma.user.create({
    data: { name: "Prayer Admin", email: `admin-${suffix}@example.invalid`, passwordHash: "x", status: "ACTIVE" },
  });
  userId = user.id;
  await prisma.masjidUser.create({ data: { masjidId, userId, role: ROLES.ADMIN, status: "ACTIVE" } });

  const secret = new TextEncoder().encode(process.env.AUTH_SECRET!);
  cookieValue = await new SignJWT({ userId, masjidId, role: ROLES.ADMIN, isPlatformAdmin: false })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(secret);
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { masjidId } });
  await prisma.masjidUser.deleteMany({ where: { masjidId } });
  await prisma.subscription.deleteMany({ where: { masjidId } }).catch(() => {});
  await prisma.masjid.delete({ where: { id: masjidId } });
  await prisma.user.delete({ where: { id: userId } });
});

describe("Masjid profile save", () => {
  it("keeps the prayer times (the profile form does not send them)", async () => {
    // Exactly what the Masjid tab form posts: no prayer-time fields.
    const result = await updateSettingsAction(
      undefined,
      form({
        name: "Prayer Times Masjid Renamed",
        address: "Station Road",
        phone: "",
        email: "",
        receiptPrefix: "PRAY",
        financialYearStartMonth: "4",
        receiptFooter: "Shukriya",
      }),
    );
    expect(result).toEqual({ ok: true });

    const after = await prisma.masjid.findUniqueOrThrow({ where: { id: masjidId } });
    expect(after.name).toBe("Prayer Times Masjid Renamed");
    expect({
      fajrTime: after.fajrTime,
      sunriseTime: after.sunriseTime,
      dhuhrTime: after.dhuhrTime,
      asrTime: after.asrTime,
      maghribTime: after.maghribTime,
      ishaTime: after.ishaTime,
      jummahTime: after.jummahTime,
    }).toEqual(TIMES);
    expect(after.prayerTimesUpdatedAt?.toISOString()).toBe(updatedAt.toISOString());
  });

  it("prayer times are still changed from the Prayer Times tab", async () => {
    const result = await updatePrayerTimesAction(undefined, form({ ...TIMES, fajrTime: "05:20" }));
    expect(result).toEqual({ ok: true });
    const after = await prisma.masjid.findUniqueOrThrow({ where: { id: masjidId } });
    expect(after.fajrTime).toBe("05:20");
    expect(after.ishaTime).toBe("19:30");
    expect(after.prayerTimesUpdatedAt!.getTime()).toBeGreaterThan(updatedAt.getTime());
  });
});
