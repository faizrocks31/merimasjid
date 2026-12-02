import { prisma } from "@/lib/db";

/**
 * One-off collection events (construction, Eid, a death in the community…):
 * a fixed amount per member, collected through ordinary dues.
 *
 * An event is a CollectionEvent row with status ACTIVE/CLOSED (the old
 * SCHEDULED/OPEN household flow never sees them). Each member's share is a
 * DuesPeriod of the event's collection whose periodStart equals the event's
 * startDate, so payments, FIFO, receipts and Due Status work unchanged.
 * startDate is the creation instant, which keeps that link unique.
 */
export const EVENT_ACTIVE = "ACTIVE";
export const EVENT_CLOSED = "CLOSED";

/** Marks the expense written when an event is closed (handed over / covered). */
export const CLOSING_MARK = "[event-close]";

// A plain NOT on a nullable column would also drop rows without a description.
const notClosing = {
  OR: [{ description: null }, { NOT: { description: { startsWith: CLOSING_MARK } } }],
};

/** Collections an event can belong to. */
export const EVENT_FREQUENCIES = ["EVENT_BASED", "ONE_TIME"] as const;

export function eventDuesWhere(event: { collectionDefinitionId: string; startDate: Date; masjidId: string }) {
  return {
    masjidId: event.masjidId,
    collectionDefinitionId: event.collectionDefinitionId,
    periodStart: event.startDate,
  };
}

export type EventSummary = {
  id: string;
  name: string;
  collectionName: string;
  amountPaise: number;
  dueDate: string;
  status: string;
  notes: string | null;
  memberCount: number;
  paidCount: number;
  partialCount: number;
  expectedPaise: number;
  collectedPaise: number;
  /** Approved + pending (not rejected) expenses recorded for the event. */
  spentPaise: number;
  accountType: string;
  closedAt: string | null;
  closeOutcome: string | null;
  closeAmountPaise: number | null;
  closeNote: string | null;
};

type DueRow = {
  periodStart: Date;
  expectedAmountPaise: number;
  allocations: { allocatedAmountPaise: number }[];
};

type EventRow = {
  id: string;
  name: string;
  startDate: Date;
  dueDate: Date;
  expectedAmountPaise: number | null;
  status: string;
  notes: string | null;
  closedAt: Date | null;
  closeOutcome: string | null;
  closeAmountPaise: number | null;
  closeNote: string | null;
  collectionDefinition: { name: string; accountType: string };
  expenses: { amountPaise: number }[];
};

function summarise(e: EventRow, dues: DueRow[]): EventSummary {
  let collected = 0;
  let expected = 0;
  let paid = 0;
  let partial = 0;
  for (const d of dues) {
    const got = d.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    collected += got;
    expected += d.expectedAmountPaise;
    if (got >= d.expectedAmountPaise) paid++;
    else if (got > 0) partial++;
  }
  return {
    id: e.id,
    name: e.name,
    collectionName: e.collectionDefinition.name,
    amountPaise: e.expectedAmountPaise ?? 0,
    dueDate: e.dueDate.toISOString(),
    status: e.status,
    notes: e.notes,
    memberCount: dues.length,
    paidCount: paid,
    partialCount: partial,
    expectedPaise: expected,
    collectedPaise: collected,
    spentPaise: e.expenses.reduce((sum, x) => sum + x.amountPaise, 0),
    accountType: e.collectionDefinition.accountType,
    closedAt: e.closedAt ? e.closedAt.toISOString() : null,
    closeOutcome: e.closeOutcome,
    closeAmountPaise: e.closeAmountPaise,
    closeNote: e.closeNote,
  };
}

const successfulAllocations = {
  where: { payment: { status: "SUCCESS" } },
  select: { allocatedAmountPaise: true },
} as const;

export async function listEvents(masjidId: string): Promise<EventSummary[]> {
  const events = await prisma.collectionEvent.findMany({
    where: { masjidId, status: { in: [EVENT_ACTIVE, EVENT_CLOSED] } },
    orderBy: { startDate: "desc" },
    include: {
      collectionDefinition: { select: { name: true, accountType: true } },
      // Spending of the event itself; the closing payout is counted separately.
      expenses: { where: { approvalStatus: { not: "REJECTED" }, ...notClosing }, select: { amountPaise: true } },
    },
  });
  if (events.length === 0) return [];

  const dues = await prisma.duesPeriod.findMany({
    where: {
      masjidId,
      OR: events.map((e) => ({ collectionDefinitionId: e.collectionDefinitionId, periodStart: e.startDate })),
    },
    select: {
      collectionDefinitionId: true,
      periodStart: true,
      expectedAmountPaise: true,
      allocations: successfulAllocations,
    },
  });

  return events.map((e) =>
    summarise(
      e,
      dues.filter(
        (d) => d.collectionDefinitionId === e.collectionDefinitionId && d.periodStart.getTime() === e.startDate.getTime(),
      ),
    ),
  );
}

export type EventMemberRow = {
  dueId: string;
  memberId: string;
  memberNo: string;
  fullName: string;
  phone: string | null;
  expectedPaise: number;
  paidPaise: number;
};

export async function getEvent(masjidId: string, eventId: string) {
  const event = await prisma.collectionEvent.findFirst({
    where: { id: eventId, masjidId, status: { in: [EVENT_ACTIVE, EVENT_CLOSED] } },
    include: {
      collectionDefinition: { select: { name: true, accountType: true } },
      // Spending of the event itself; the closing payout is counted separately.
      expenses: { where: { approvalStatus: { not: "REJECTED" }, ...notClosing }, select: { amountPaise: true } },
    },
  });
  if (!event) return null;

  const dues = await prisma.duesPeriod.findMany({
    where: eventDuesWhere(event),
    select: {
      id: true,
      periodStart: true,
      expectedAmountPaise: true,
      member: { select: { id: true, memberNo: true, fullName: true, phone: true } },
      allocations: successfulAllocations,
    },
    orderBy: { member: { memberNo: "asc" } },
  });

  const members: EventMemberRow[] = dues.map((d) => ({
    dueId: d.id,
    memberId: d.member.id,
    memberNo: d.member.memberNo,
    fullName: d.member.fullName,
    phone: d.member.phone,
    expectedPaise: d.expectedAmountPaise,
    paidPaise: d.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0),
  }));

  const expenses = await prisma.expense.findMany({
    where: { masjidId, collectionEventId: event.id, ...notClosing },
    orderBy: { date: "desc" },
    select: { id: true, expenseNo: true, date: true, payee: true, amountPaise: true, description: true, approvalStatus: true },
  });

  return {
    event: summarise(event, dues),
    members,
    collectionDefinitionId: event.collectionDefinitionId,
    expenses: expenses.map((x) => ({ ...x, date: x.date.toISOString() })),
  };
}

/** Event names for dues, keyed "collectionDefinitionId|periodStartMs" (for receipts). */
export async function eventNamesForDues(
  masjidId: string,
  dues: { collectionDefinitionId: string; periodStart: Date }[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (dues.length === 0) return out;
  const events = await prisma.collectionEvent.findMany({
    where: {
      masjidId,
      status: { in: [EVENT_ACTIVE, EVENT_CLOSED] },
      OR: dues.map((d) => ({ collectionDefinitionId: d.collectionDefinitionId, startDate: d.periodStart })),
    },
    select: { name: true, collectionDefinitionId: true, startDate: true },
  });
  for (const e of events) out.set(`${e.collectionDefinitionId}|${e.startDate.getTime()}`, e.name);
  return out;
}
