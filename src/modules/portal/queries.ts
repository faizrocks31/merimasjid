import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { eventNamesForDues } from "@/modules/events/events";
import { buildCategoryText, duePeriodLabel, type PeriodLocale } from "@/modules/receipts/period-label";

/**
 * The member portal only ever reads the signed-in member's own row.
 * The member id comes from the session-resolved user, never the URL.
 */
export async function requirePortalMember() {
  const user = await requireUser();
  if (user.role !== ROLES.MEMBER || !user.memberId || !user.masjidId) notFound();

  const member = await prisma.member.findFirst({
    where: { id: user.memberId, masjidId: user.masjidId },
    include: {
      masjid: {
        select: {
          name: true,
          address: true,
          phone: true,
          email: true,
          fajrTime: true,
          sunriseTime: true,
          dhuhrTime: true,
          asrTime: true,
          maghribTime: true,
          ishaTime: true,
          jummahTime: true,
          prayerTimesUpdatedAt: true,
        }
      }
    },
  });
  if (!member) notFound();
  return { user, member };
}

/**
 * Everything the portal pages show about dues and payments. Each due carries
 * `title` (its collection or event name) and `periodLabel` (the month/year it
 * is for); each payment carries `purpose`, e.g. "Monthly Chanda: जनवरी 2026",
 * in the member's language.
 */
export async function portalSummary(memberId: string, masjidId: string, locale: PeriodLocale = "hi") {
  const [periods, payments] = await Promise.all([
    prisma.duesPeriod.findMany({
      where: { memberId, masjidId },
      include: {
        plan: { include: { collectionDefinition: { select: { name: true, frequency: true } } } },
        collectionDefinition: { select: { name: true, frequency: true } },
        allocations: { where: { payment: { status: "SUCCESS" } }, select: { allocatedAmountPaise: true } },
      },
      orderBy: { dueDate: "asc" },
    }),
    prisma.payment.findMany({
      where: { donorMemberId: memberId, masjidId },
      orderBy: { paymentDate: "desc" },
      take: 100,
      include: {
        allocations: {
          orderBy: { createdAt: "asc" },
          include: {
            collectionDefinition: { select: { name: true, frequency: true } },
            // The month/year a payment was for comes from the due it settled.
            duesPeriod: { select: { periodStart: true, periodEnd: true } },
            collectionEvent: { select: { startDate: true, applicableMonth: true, applicableYear: true } },
          },
        },
      },
    }),
  ]);

  // One-off event dues are shown by the event's own name (as on the receipt).
  const eventNames = await eventNamesForDues(masjidId, [
    ...periods.map((p) => ({ collectionDefinitionId: p.collectionDefinitionId, periodStart: p.periodStart })),
    ...payments.flatMap((p) =>
      p.allocations
        .filter((a) => a.duesPeriod)
        .map((a) => ({ collectionDefinitionId: a.collectionDefinitionId, periodStart: a.duesPeriod!.periodStart })),
    ),
  ]);
  const eventKey = (definitionId: string, start: Date) => `${definitionId}|${start.getTime()}`;

  const labelledPeriods = periods.map((p) => {
    const def = p.plan?.collectionDefinition ?? p.collectionDefinition;
    const eventName = eventNames.get(eventKey(p.collectionDefinitionId, p.periodStart)) ?? null;
    return {
      ...p,
      title: eventName ?? def?.name ?? "—",
      periodLabel: eventName ? "" : duePeriodLabel({ periodStart: p.periodStart, periodEnd: p.periodEnd, frequency: def?.frequency }, locale),
    };
  });

  const labelledPayments = payments.map((p) => {
    const text = buildCategoryText(
      p.allocations.map((a) => ({
        ...a,
        eventName: a.duesPeriod ? eventNames.get(eventKey(a.collectionDefinitionId, a.duesPeriod.periodStart)) ?? null : null,
      })),
      locale,
    );
    return { ...p, purpose: text === "—" ? "" : text };
  });

  const open = labelledPeriods
    .filter((p) => p.status === "PENDING" || p.status === "PARTIAL")
    .map((p) => {
      const allocated = p.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
      return { ...p, allocatedPaise: allocated, outstandingPaise: Math.max(p.expectedAmountPaise - allocated, 0) };
    })
    .filter((p) => p.outstandingPaise > 0);

  const outstandingPaise = open.reduce((s, p) => s + p.outstandingPaise, 0);
  const paidPaise = labelledPayments
    .filter((p) => p.status === "SUCCESS")
    .reduce((s, p) => s + p.amountPaise, 0);
  const nextDue = open[0] ?? null;

  return { periods: labelledPeriods, open, outstandingPaise, paidPaise, payments: labelledPayments, nextDue };
}
