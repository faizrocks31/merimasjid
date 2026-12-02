import { prisma } from "@/lib/db";
import { slotPeriod, slotKey } from "@/lib/dues-slots";

/** IST calendar year and 0-based month right now. */
function istNow(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "numeric" }).formatToParts(new Date());
  return {
    year: Number(parts.find((p) => p.type === "year")?.value),
    month: Number(parts.find((p) => p.type === "month")?.value) - 1,
  };
}

export type MissingDues = { collectionId: string; collectionName: string; slot: string; year: number; month: number };

/**
 * Monthly collections in use (they have dues before) whose dues for the
 * current month have not been created for anyone yet.
 */
export async function missingMonthlyDues(masjidId: string): Promise<MissingDues[]> {
  const { year, month } = istNow();
  const { periodStart, periodEnd } = slotPeriod("MONTHLY", { year, index: month });
  const monthly = await prisma.collectionDefinition.findMany({
    where: { masjidId, active: true, frequency: "MONTHLY", defaultAmountPaise: { gt: 0 }, duesPeriods: { some: {} } },
    select: { id: true, name: true },
  });
  const out: MissingDues[] = [];
  for (const c of monthly) {
    // A day of slack catches older rows saved a few hours off.
    const has = await prisma.duesPeriod.count({
      where: {
        collectionDefinitionId: c.id,
        periodStart: { gte: new Date(periodStart.getTime() - 86400000), lte: new Date(periodEnd.getTime() - 86400000) },
      },
    });
    if (has === 0) out.push({ collectionId: c.id, collectionName: c.name, slot: slotKey({ year, index: month }), year, month });
  }
  return out;
}

export type SetupStep = { key: string; done: boolean; href: string };

/** First steps for a new masjid; the dashboard hides the card once all are done. */
export async function setupProgress(masjidId: string): Promise<SetupStep[]> {
  const [masjid, collections, members, dues, payments] = await Promise.all([
    prisma.masjid.findUnique({ where: { id: masjidId }, select: { address: true, phone: true } }),
    prisma.collectionDefinition.count({ where: { masjidId, active: true } }),
    prisma.member.count({ where: { masjidId } }),
    prisma.duesPeriod.count({ where: { masjidId } }),
    prisma.payment.count({ where: { masjidId } }),
  ]);
  return [
    { key: "setupMasjid", done: !!(masjid?.address && masjid?.phone), href: "/settings" },
    { key: "setupCollections", done: collections > 0, href: "/settings?tab=collections" },
    { key: "setupMembers", done: members > 0, href: "/members/new" },
    { key: "setupDues", done: dues > 0, href: "/collections/generate" },
    { key: "setupPayment", done: payments > 0, href: "/collections/new" },
  ];
}
