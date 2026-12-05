import "server-only";
import { prisma } from "@/lib/db";
import { eventNamesForDues } from "@/modules/events/events";
import { duePeriodLabel, type PeriodLocale } from "@/modules/receipts/period-label";

export interface MemberDueRow {
  id: string;
  collectionName: string;
  periodLabel: string;
  dueDate: string;
  expectedAmountPaise: number;
  paidAmountPaise: number;
  outstandingAmountPaise: number;
  status: "PAID" | "PENDING" | "PARTIAL";
}

export interface MemberDuesResult {
  memberId: string;
  memberName: string;
  memberNo: string;
  memberStatus: string;
  totalExpectedPaise: number;
  totalPaidPaise: number;
  totalOutstandingPaise: number;
  dues: MemberDueRow[];
}

export const MEMBER_SEARCH_MIN_LENGTH = 2;
export const MEMBER_SEARCH_MAX_MEMBERS = 10;

/**
 * Every due of the members whose name or member number matches `term`, across
 * all collections and years. Always scoped to one masjid.
 */
export async function searchMemberDues(
  masjidId: string,
  term: string,
  locale: PeriodLocale = "hi",
  memberStatus?: string | null,
): Promise<MemberDuesResult[]> {
  const q = term.trim();
  if (q.length < MEMBER_SEARCH_MIN_LENGTH) return [];

  const members = await prisma.member.findMany({
    where: {
      masjidId,
      ...(memberStatus && memberStatus !== "ALL" && (memberStatus === "ACTIVE" || memberStatus === "INACTIVE") ? { status: memberStatus } : {}),
      OR: [
        { fullName: { contains: q, mode: "insensitive" } },
        { memberNo: { contains: q, mode: "insensitive" } },
      ],
    },
    select: { id: true, fullName: true, memberNo: true, status: true },
    orderBy: { fullName: "asc" },
    take: MEMBER_SEARCH_MAX_MEMBERS,
  });
  if (members.length === 0) return [];

  const periods = await prisma.duesPeriod.findMany({
    where: { masjidId, memberId: { in: members.map((m) => m.id) } },
    include: {
      plan: { include: { collectionDefinition: { select: { name: true, frequency: true } } } },
      collectionDefinition: { select: { name: true, frequency: true } },
      allocations: { where: { payment: { status: "SUCCESS" } }, select: { allocatedAmountPaise: true } },
    },
    orderBy: { dueDate: "desc" },
  });

  const eventNames = await eventNamesForDues(
    masjidId,
    periods.map((p) => ({ collectionDefinitionId: p.collectionDefinitionId, periodStart: p.periodStart })),
  );

  return members.map((m) => {
    const dues: MemberDueRow[] = periods
      .filter((p) => p.memberId === m.id)
      .map((p) => {
        const def = p.plan?.collectionDefinition ?? p.collectionDefinition;
        const eventName = eventNames.get(`${p.collectionDefinitionId}|${p.periodStart.getTime()}`) ?? null;
        const paid = p.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
        const status: MemberDueRow["status"] = paid <= 0 ? "PENDING" : paid >= p.expectedAmountPaise ? "PAID" : "PARTIAL";
        return {
          id: p.id,
          collectionName: eventName ?? def?.name ?? "—",
          periodLabel: eventName ? "" : duePeriodLabel({ periodStart: p.periodStart, periodEnd: p.periodEnd, frequency: def?.frequency }, locale),
          dueDate: p.dueDate.toISOString(),
          expectedAmountPaise: p.expectedAmountPaise,
          paidAmountPaise: paid,
          outstandingAmountPaise: Math.max(p.expectedAmountPaise - paid, 0),
          status,
        };
      });
    return {
      memberId: m.id,
      memberName: m.fullName,
      memberNo: m.memberNo,
      memberStatus: m.status,
      totalExpectedPaise: dues.reduce((s, d) => s + d.expectedAmountPaise, 0),
      totalPaidPaise: dues.reduce((s, d) => s + d.paidAmountPaise, 0),
      totalOutstandingPaise: dues.reduce((s, d) => s + d.outstandingAmountPaise, 0),
      dues,
    };
  });
}
