import "server-only";
import { prisma } from "@/lib/db";
import { addDays, addMonths, financialYearRange, monthPeriod, startOfToday } from "@/lib/dates";

export type DateRange = { from: Date; toExclusive: Date };

/**
 * Money held for others (collections marked AMANAT, e.g. a death fund) is
 * not the masjid's: it stays out of the masjid's income/expense totals.
 */
export const notAmanatPayment = {
  NOT: { allocations: { some: { collectionDefinition: { accountType: "AMANAT" } } } },
};
export const notAmanatExpense = {
  NOT: { collectionDefinition: { is: { accountType: "AMANAT" } } },
};

/** Net collection is gross SUCCESS payments minus reversals in the range. */
export async function collectionSummary(masjidId: string, range: DateRange) {
  const [gross, reversed] = await Promise.all([
    prisma.payment.aggregate({
      where: { masjidId, paymentDate: { gte: range.from, lt: range.toExclusive }, ...notAmanatPayment },
      _sum: { amountPaise: true },
      _count: true,
    }),
    prisma.payment.aggregate({
      where: {
        masjidId,
        status: "REVERSED",
        paymentDate: { gte: range.from, lt: range.toExclusive },
        ...notAmanatPayment,
      },
      _sum: { amountPaise: true },
      _count: true,
    }),
  ]);

  const grossPaise = gross._sum.amountPaise ?? 0;
  const reversedPaise = reversed._sum.amountPaise ?? 0;

  return {
    grossPaise,
    reversedPaise,
    netPaise: grossPaise - reversedPaise,
    count: gross._count,
    reversedCount: reversed._count,
  };
}

export async function expenseSummary(masjidId: string, range: DateRange) {
  const agg = await prisma.expense.aggregate({
    where: {
      masjidId,
      approvalStatus: "APPROVED",
      date: { gte: range.from, lt: range.toExclusive },
      ...notAmanatExpense,
    },
    _sum: { amountPaise: true },
    _count: true,
  });
  return { totalPaise: agg._sum.amountPaise ?? 0, count: agg._count };
}

/** Outstanding = sum over due periods of max(expected − valid allocations, 0). */
export async function outstandingDues(masjidId: string) {
  const periods = await prisma.duesPeriod.findMany({
    where: { masjidId, status: { in: ["PENDING", "PARTIAL"] } },
    select: {
      expectedAmountPaise: true,
      allocations: {
        where: { payment: { status: "SUCCESS" } },
        select: { allocatedAmountPaise: true },
      },
    },
  });

  let total = 0;
  let periodsCount = 0;
  for (const p of periods) {
    const allocated = p.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    const remaining = Math.max(p.expectedAmountPaise - allocated, 0);
    if (remaining > 0) {
      total += remaining;
      periodsCount++;
    }
  }
  return { totalPaise: total, periods: periodsCount };
}

export function ranges() {
  const today = startOfToday();
  const now = new Date();
  const month = monthPeriod(
    Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric" }).format(now)),
    Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", month: "2-digit" }).format(now)),
  );
  return {
    today: { from: today, toExclusive: addDays(today, 1) },
    month: { from: month.start, toExclusive: addDays(month.end, 1) },
    year: financialYearRange(now, 4),
  };
}

export async function monthlyTrend(masjidId: string, months = 6) {
  const now = new Date();
  const buckets: { label: string; range: { from: Date; toExclusive: Date } }[] = [];

  for (let i = months - 1; i >= 0; i--) {
    const anchor = addMonths(now, -i);
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(anchor);
    const year = Number(parts.find((p) => p.type === "year")?.value);
    const month = Number(parts.find((p) => p.type === "month")?.value);
    const { start, end } = monthPeriod(year, month);
    buckets.push({
      label: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", month: "short" }).format(start),
      range: { from: start, toExclusive: addDays(end, 1) },
    });
  }

  // All months in parallel: one DB round trip of latency instead of `months`.
  return Promise.all(
    buckets.map(async ({ label, range }) => {
      const [c, e] = await Promise.all([collectionSummary(masjidId, range), expenseSummary(masjidId, range)]);
      return { label, grossPaise: c.grossPaise, netPaise: c.netPaise, expensesPaise: e.totalPaise };
    }),
  );
}

export async function categoryTotals(masjidId: string, range: DateRange) {
  const rows = await prisma.paymentAllocation.groupBy({
    by: ["collectionDefinitionId"],
    where: {
      masjidId,
      payment: { status: "SUCCESS", paymentDate: { gte: range.from, lt: range.toExclusive } },
    },
    _sum: { allocatedAmountPaise: true },
  });

  const definitions = await prisma.collectionDefinition.findMany({
    where: { masjidId },
    include: { baseCategory: { select: { code: true, name: true } }, subcategory: { select: { code: true, name: true } } },
  });
  const byId = new Map(definitions.map((d) => [d.id, d]));

  return rows
    .map((r) => {
      const def = byId.get(r.collectionDefinitionId);
      return {
        id: r.collectionDefinitionId,
        name: def?.name ?? "Unknown",
        baseCategory: def?.baseCategory.name ?? "",
        subcategory: def?.subcategory.name ?? "",
        totalPaise: r._sum.allocatedAmountPaise ?? 0,
      };
    })
    .sort((a, b) => b.totalPaise - a.totalPaise);
}

export async function eventTotals(masjidId: string, range: DateRange) {
  const events = await prisma.collectionEvent.findMany({
    where: { masjidId },
    orderBy: { dueDate: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      startDate: true,
      endDate: true,
      dueDate: true,
      applicableMonth: true,
      applicableYear: true,
      expectedAmountPaise: true,
      collectionDefinition: { select: { id: true, name: true } },
      assignments: {
        select: { id: true, expectedAmountPaise: true, status: true },
      },
      allocations: {
        where: { payment: { status: "SUCCESS", paymentDate: { gte: range.from, lt: range.toExclusive } } },
        select: { allocatedAmountPaise: true },
      },
    },
  });

  return events.map((e) => {
    const receivedPaise = e.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    const assignedPaise = e.assignments.reduce((s, a) => s + a.expectedAmountPaise, 0);
    const expectedPaise = e.assignments.length > 0 ? assignedPaise : (e.expectedAmountPaise ?? 0);
    return {
      id: e.id,
      name: e.name,
      collectionDefinitionName: e.collectionDefinition.name,
      status: e.status,
      startDate: e.startDate,
      endDate: e.endDate,
      dueDate: e.dueDate,
      applicableMonth: e.applicableMonth,
      applicableYear: e.applicableYear,
      expectedPaise,
      receivedPaise,
      outstandingPaise: Math.max(expectedPaise - receivedPaise, 0),
      householdCount: e.assignments.length,
      paidHouseholds: e.assignments.filter((a) => a.status === "PAID").length,
    };
  });
}

export async function modeTotals(masjidId: string, range: DateRange) {
  const rows = await prisma.payment.groupBy({
    by: ["mode"],
    where: { masjidId, status: "SUCCESS", paymentDate: { gte: range.from, lt: range.toExclusive } },
    _sum: { amountPaise: true },
    _count: true,
  });
  return rows.map((r) => ({ mode: r.mode, totalPaise: r._sum.amountPaise ?? 0, count: r._count }));
}

export async function collectorTotals(masjidId: string, range: DateRange) {
  const rows = await prisma.payment.groupBy({
    by: ["enteredBy"],
    where: { masjidId, status: "SUCCESS", paymentDate: { gte: range.from, lt: range.toExclusive } },
    _sum: { amountPaise: true },
    _count: true,
  });
  const users = await prisma.user.findMany({
    where: { id: { in: rows.map((r) => r.enteredBy) } },
    select: { id: true, name: true },
  });
  const byId = new Map(users.map((u) => [u.id, u.name]));
  return rows
    .map((r) => ({ name: byId.get(r.enteredBy) ?? "Unknown", totalPaise: r._sum.amountPaise ?? 0, count: r._count }))
    .sort((a, b) => b.totalPaise - a.totalPaise);
}

export async function pendingDueRows(masjidId: string, limit = 200) {
  const periods = await prisma.duesPeriod.findMany({
    where: { masjidId, status: { in: ["PENDING", "PARTIAL"] } },
    include: {
      member: { select: { id: true, fullName: true, memberNo: true, phone: true } },
      collectionDefinition: { select: { id: true, name: true } },
      allocations: { where: { payment: { status: "SUCCESS" } }, select: { allocatedAmountPaise: true } },
    },
    orderBy: { dueDate: "asc" },
    take: limit,
  });

  return periods
    .map((p) => {
      const allocated = p.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
      return {
        id: p.id,
        memberId: p.member.id,
        memberName: p.member.fullName,
        memberNo: p.member.memberNo,
        phone: p.member.phone,
        collectionDefinitionName: p.collectionDefinition.name,
        periodStart: p.periodStart,
        periodEnd: p.periodEnd,
        dueDate: p.dueDate,
        expectedPaise: p.expectedAmountPaise,
        allocatedPaise: allocated,
        outstandingPaise: Math.max(p.expectedAmountPaise - allocated, 0),
        status: p.status,
      };
    })
    .filter((r) => r.outstandingPaise > 0);
}
/** Approved expenses in the range, grouped by expense category (largest first). */
export async function expenseCategoryTotals(masjidId: string, range: DateRange) {
  const groups = await prisma.expense.groupBy({
    by: ["categoryId"],
    where: { masjidId, approvalStatus: "APPROVED", date: { gte: range.from, lt: range.toExclusive } },
    _sum: { amountPaise: true },
    _count: true,
  });
  if (groups.length === 0) return [];
  const categories = await prisma.expenseCategory.findMany({
    where: { id: { in: groups.map((g) => g.categoryId) } },
    select: { id: true, name: true },
  });
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return groups
    .map((g) => ({ name: names.get(g.categoryId) ?? "—", count: g._count, totalPaise: g._sum.amountPaise ?? 0 }))
    .sort((a, b) => b.totalPaise - a.totalPaise);
}

export type AccountBalance = { id: string; name: string; accountType: string; collectedPaise: number; spentPaise: number };

/**
 * Running balance of every special fund and amanat collection: all money
 * received for it minus the (approved) expenses paid from it.
 */
export async function accountBalances(masjidId: string): Promise<AccountBalance[]> {
  const defs = await prisma.collectionDefinition.findMany({
    where: { masjidId, accountType: { in: ["FUND", "AMANAT"] } },
    select: { id: true, name: true, accountType: true },
    orderBy: { name: "asc" },
  });
  if (defs.length === 0) return [];
  const ids = defs.map((d) => d.id);
  const [received, spent, covered] = await Promise.all([
    prisma.paymentAllocation.groupBy({
      by: ["collectionDefinitionId"],
      where: { collectionDefinitionId: { in: ids }, payment: { status: "SUCCESS" } },
      _sum: { allocatedAmountPaise: true },
    }),
    prisma.expense.groupBy({
      by: ["collectionDefinitionId"],
      where: { masjidId, collectionDefinitionId: { in: ids }, approvalStatus: "APPROVED" },
      _sum: { amountPaise: true },
    }),
    // Shortfalls of closed amanat events that the masjid paid in.
    prisma.collectionEvent.groupBy({
      by: ["collectionDefinitionId"],
      where: { masjidId, collectionDefinitionId: { in: ids }, closeOutcome: "COVERED" },
      _sum: { closeAmountPaise: true },
    }),
  ]);
  return defs.map((d) => ({
    ...d,
    collectedPaise:
      (received.find((r) => r.collectionDefinitionId === d.id)?._sum.allocatedAmountPaise ?? 0) +
      (covered.find((r) => r.collectionDefinitionId === d.id)?._sum.closeAmountPaise ?? 0),
    spentPaise: spent.find((r) => r.collectionDefinitionId === d.id)?._sum.amountPaise ?? 0,
  }));
}
