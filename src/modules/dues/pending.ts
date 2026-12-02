import { prisma } from "@/lib/db";
import { buildCategoryText } from "@/modules/receipts/period-label";
import { eventNamesForDues } from "@/modules/events/events";

/** One line of what a member still owes, e.g. Monthly Chanda · मार्च–जून 2026 · ₹600. */
export type PendingGroup = { name: string; detail: string; amountPaise: number };

export type MemberPending = {
  memberId: string;
  memberNo: string;
  fullName: string;
  phone: string | null;
  totalPaise: number;
  groups: PendingGroup[];
};

/**
 * Unpaid dues per member, grouped per collection (or per one-off event) with
 * the months/years in plain Hindi. Pass memberIds to limit the members.
 */
export async function getPendingDues(masjidId: string, memberIds?: string[]): Promise<MemberPending[]> {
  const dues = await prisma.duesPeriod.findMany({
    where: {
      masjidId,
      status: { in: ["PENDING", "PARTIAL"] },
      member: { status: "ACTIVE" },
      ...(memberIds ? { memberId: { in: memberIds } } : {}),
    },
    orderBy: { dueDate: "asc" },
    select: {
      memberId: true,
      collectionDefinitionId: true,
      periodStart: true,
      periodEnd: true,
      expectedAmountPaise: true,
      collectionDefinition: { select: { name: true, frequency: true } },
      member: { select: { memberNo: true, fullName: true, phone: true } },
      allocations: { where: { payment: { status: "SUCCESS" } }, select: { allocatedAmountPaise: true } },
    },
  });

  const eventNames = await eventNamesForDues(
    masjidId,
    dues.map((d) => ({ collectionDefinitionId: d.collectionDefinitionId, periodStart: d.periodStart })),
  );

  type Row = (typeof dues)[number] & { left: number; eventName: string | null };
  const byMember = new Map<string, Row[]>();
  for (const d of dues) {
    const left = d.expectedAmountPaise - d.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    if (left <= 0) continue;
    const eventName = eventNames.get(`${d.collectionDefinitionId}|${d.periodStart.getTime()}`) ?? null;
    const list = byMember.get(d.memberId) ?? [];
    list.push({ ...d, left, eventName });
    byMember.set(d.memberId, list);
  }

  const out: MemberPending[] = [];
  for (const [memberId, rows] of byMember) {
    const groupsByName = new Map<string, Row[]>();
    for (const r of rows) {
      const key = r.eventName ?? r.collectionDefinition.name;
      groupsByName.set(key, [...(groupsByName.get(key) ?? []), r]);
    }
    const groups: PendingGroup[] = [...groupsByName].map(([name, list]) => {
      // "Monthly Chanda: मार्च–जून 2026" → detail "मार्च–जून 2026"
      const text = list[0].eventName
        ? name
        : buildCategoryText(
            list.map((r) => ({
              collectionDefinition: r.collectionDefinition,
              duesPeriod: { periodStart: r.periodStart, periodEnd: r.periodEnd },
            })),
          );
      const detail = text.startsWith(name) ? text.slice(name.length).replace(/^[:\s]+/, "") : "";
      return { name, detail, amountPaise: list.reduce((s, r) => s + r.left, 0) };
    });
    const m = rows[0].member;
    out.push({
      memberId,
      memberNo: m.memberNo,
      fullName: m.fullName,
      phone: m.phone,
      totalPaise: groups.reduce((s, g) => s + g.amountPaise, 0),
      groups,
    });
  }
  return out.sort((a, b) => b.totalPaise - a.totalPaise);
}
