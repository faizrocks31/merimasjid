"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
// Every action here changes data, so a frozen (read-only) masjid is refused.
import { requireWritableStaff as requireStaff } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/write";
import { recomputePeriodStatus } from "@/lib/dues";
import { parseIstDate } from "@/lib/dues-slots";
import { EVENT_ACTIVE, EVENT_CLOSED, EVENT_FREQUENCIES, CLOSING_MARK, eventDuesWhere } from "./events";
import { can } from "@/lib/permissions";
import { nextExpenseNumber } from "@/lib/receipts/numbering";

export type EventActionState = {
  ok?: boolean;
  error?: string;
  eventId?: string;
  created?: number;
} | undefined;

function readAmountPaise(value: FormDataEntryValue | null): number | null {
  const rupees = Number(String(value ?? "").replace(/[,\s₹]/g, ""));
  if (!Number.isFinite(rupees) || rupees <= 0 || rupees > 10_000_000) return null;
  return Math.round(rupees * 100);
}

/** End of the last date (23:59:59.999 IST), used as the dues' periodEnd. */
function endOfIstDay(d: Date): Date {
  return new Date(d.getTime() + 86400000 - 1);
}

function revalidateEvents(eventId?: string) {
  revalidatePath("/collections/events");
  if (eventId) revalidatePath(`/collections/events/${eventId}`);
  revalidatePath("/collections/due-status");
  revalidatePath("/collections/new");
  revalidatePath("/members");
}

export async function createEventAction(_prev: EventActionState, formData: FormData): Promise<EventActionState> {
  const user = await requireStaff();
  assertCan(user.role, "collection:write");
  const masjidId = user.masjidId!;

  const name = String(formData.get("name") ?? "").trim();
  const collectionDefinitionId = String(formData.get("collectionDefinitionId") ?? "");
  const amountPaise = readAmountPaise(formData.get("amount"));
  const dueDate = parseIstDate(String(formData.get("dueDate") ?? ""));
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const memberMode = String(formData.get("memberMode") ?? "all");
  let memberIds: string[] = [];
  try {
    memberIds = JSON.parse(String(formData.get("memberIds") ?? "[]"));
  } catch {
    memberIds = [];
  }

  if (name.length < 2 || name.length > 120) return { error: "name" };
  if (!amountPaise) return { error: "amount" };
  if (!dueDate) return { error: "dueDate" };
  if (memberMode === "some" && memberIds.length === 0) return { error: "members" };

  const definition = await prisma.collectionDefinition.findFirst({
    where: { id: collectionDefinitionId, masjidId, active: true },
  });
  if (!definition || !(EVENT_FREQUENCIES as readonly string[]).includes(definition.frequency)) {
    return { error: "collection" };
  }

  const members = await prisma.member.findMany({
    where: { masjidId, status: "ACTIVE", ...(memberMode === "some" ? { id: { in: memberIds } } : {}) },
    select: { id: true },
  });
  if (members.length === 0) return { error: "members" };

  // The creation instant is the event's key for its dues (see events.ts).
  const startDate = new Date();
  const periodEnd = endOfIstDay(dueDate < startDate ? startDate : dueDate);

  const result = await prisma.$transaction(async (tx) => {
    const event = await tx.collectionEvent.create({
      data: {
        masjidId,
        collectionDefinitionId,
        name,
        startDate,
        endDate: periodEnd,
        dueDate,
        expectedAmountPaise: amountPaise,
        status: EVENT_ACTIVE,
        notes,
        createdBy: user.id,
      },
    });

    const created = await tx.duesPeriod.createMany({
      data: members.map((m) => ({
        masjidId,
        collectionDefinitionId,
        memberId: m.id,
        periodStart: startDate,
        periodEnd,
        dueDate,
        expectedAmountPaise: amountPaise,
        status: "PENDING",
      })),
      skipDuplicates: true,
    });

    // Event dues are settled oldest-first and taken on the Receive payment
    // page, so make sure the collection is set up for that.
    if (definition.settlementPolicy !== "OLDEST_FIRST" || !definition.showInPaymentReceived) {
      await tx.collectionDefinition.update({
        where: { id: definition.id },
        data: { settlementPolicy: "OLDEST_FIRST", showInPaymentReceived: true },
      });
    }

    await writeAudit(tx, {
      masjidId,
      actorUserId: user.id,
      action: "event.create",
      entityType: "CollectionEvent",
      entityId: event.id,
      after: { name, collection: definition.name, amountPaise, dueDate: dueDate.toISOString(), members: created.count },
    });

    return { eventId: event.id, created: created.count };
  });

  revalidateEvents(result.eventId);
  return { ok: true, ...result };
}

export async function updateEventAction(_prev: EventActionState, formData: FormData): Promise<EventActionState> {
  const user = await requireStaff();
  assertCan(user.role, "collection:write");
  const masjidId = user.masjidId!;

  const eventId = String(formData.get("eventId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const amountPaise = readAmountPaise(formData.get("amount"));
  const dueDate = parseIstDate(String(formData.get("dueDate") ?? ""));
  const notes = String(formData.get("notes") ?? "").trim() || null;

  if (name.length < 2 || name.length > 120) return { error: "name" };
  if (!amountPaise) return { error: "amount" };
  if (!dueDate) return { error: "dueDate" };

  const event = await prisma.collectionEvent.findFirst({
    where: { id: eventId, masjidId, status: { in: [EVENT_ACTIVE, EVENT_CLOSED] } },
  });
  if (!event) return { error: "notFound" };

  await prisma.$transaction(async (tx) => {
    await tx.collectionEvent.update({
      where: { id: event.id },
      data: { name, notes, dueDate, expectedAmountPaise: amountPaise },
    });
    // Same amount and last date for every member's share; statuses are
    // recomputed so a raised amount turns PAID shares back into PARTIAL.
    const dues = await tx.duesPeriod.findMany({ where: eventDuesWhere(event), select: { id: true } });
    await tx.duesPeriod.updateMany({
      where: eventDuesWhere(event),
      data: { expectedAmountPaise: amountPaise, dueDate },
    });
    for (const d of dues) await recomputePeriodStatus(tx, d.id);

    await writeAudit(tx, {
      masjidId,
      actorUserId: user.id,
      action: "event.update",
      entityType: "CollectionEvent",
      entityId: event.id,
      before: { name: event.name, amountPaise: event.expectedAmountPaise, dueDate: event.dueDate.toISOString() },
      after: { name, amountPaise, dueDate: dueDate.toISOString() },
    });
  });

  revalidateEvents(event.id);
  return { ok: true, eventId: event.id };
}

/** Deletes an event and its dues — only while nobody has paid towards it. */
export async function deleteEventAction(eventId: string): Promise<EventActionState> {
  const user = await requireStaff();
  assertCan(user.role, "collection:write");
  const masjidId = user.masjidId!;

  const event = await prisma.collectionEvent.findFirst({
    where: { id: eventId, masjidId, status: { in: [EVENT_ACTIVE, EVENT_CLOSED] } },
  });
  if (!event) return { error: "notFound" };

  const paid = await prisma.paymentAllocation.count({
    where: { duesPeriod: eventDuesWhere(event) },
  });
  if (paid > 0) return { error: "hasPayments" };

  await prisma.$transaction(async (tx) => {
    await tx.duesPeriod.deleteMany({ where: eventDuesWhere(event) });
    await tx.collectionEvent.delete({ where: { id: event.id } });
    await writeAudit(tx, {
      masjidId,
      actorUserId: user.id,
      action: "event.delete",
      entityType: "CollectionEvent",
      entityId: event.id,
      before: { name: event.name },
    });
  });

  revalidateEvents();
  return { ok: true };
}


type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Finds or creates an expense category by name for this masjid. */
async function categoryId(tx: Tx, masjidId: string, name: string): Promise<string> {
  const found = await tx.expenseCategory.findFirst({ where: { masjidId, name }, select: { id: true } });
  if (found) return found.id;
  const created = await tx.expenseCategory.create({ data: { masjidId, name }, select: { id: true } });
  return created.id;
}

async function writeEventExpense(
  tx: Tx,
  args: {
    masjidId: string;
    userId: string;
    approved: boolean;
    category: string;
    payee: string;
    amountPaise: number;
    date: Date;
    description: string | null;
    collectionDefinitionId: string | null;
    collectionEventId: string | null;
  },
) {
  const masjid = await tx.masjid.findUnique({ where: { id: args.masjidId }, select: { financialYearStartMonth: true } });
  const expenseNo = await nextExpenseNumber(tx, args.masjidId, args.date, masjid?.financialYearStartMonth ?? 4);
  return tx.expense.create({
    data: {
      masjidId: args.masjidId,
      expenseNo,
      categoryId: await categoryId(tx, args.masjidId, args.category),
      date: args.date,
      payee: args.payee,
      amountPaise: args.amountPaise,
      mode: "CASH",
      description: args.description,
      enteredBy: args.userId,
      approvalStatus: args.approved ? "APPROVED" : "PENDING",
      collectionDefinitionId: args.collectionDefinitionId,
      collectionEventId: args.collectionEventId,
    },
  });
}

/** An expense paid from the event's money (kafan, kabristan, mistri…). */
export async function addEventExpenseAction(_prev: EventActionState, formData: FormData): Promise<EventActionState> {
  const user = await requireStaff();
  assertCan(user.role, "expense:create");
  const masjidId = user.masjidId!;

  const eventId = String(formData.get("eventId") ?? "");
  const payee = String(formData.get("payee") ?? "").trim();
  const amountPaise = readAmountPaise(formData.get("amount"));
  const date = parseIstDate(String(formData.get("date") ?? ""));
  const note = String(formData.get("note") ?? "").trim() || null;
  if (payee.length < 2) return { error: "payee" };
  if (!amountPaise) return { error: "amount" };
  if (!date) return { error: "date" };

  const event = await prisma.collectionEvent.findFirst({ where: { id: eventId, masjidId, status: EVENT_ACTIVE } });
  if (!event) return { error: "notFound" };

  await prisma.$transaction(async (tx) => {
    const created = await writeEventExpense(tx, {
      masjidId,
      userId: user.id,
      // Recorded by someone who may approve expenses: no second step needed.
      approved: can(user.role, "expense:approve"),
      category: event.name.slice(0, 60),
      payee,
      amountPaise,
      date,
      description: note,
      collectionDefinitionId: event.collectionDefinitionId,
      collectionEventId: event.id,
    });
    await writeAudit(tx, {
      masjidId,
      actorUserId: user.id,
      action: "event.expense",
      entityType: "Expense",
      entityId: created.id,
      after: { event: event.name, payee, amountPaise },
    });
  });

  revalidateEvents(event.id);
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  return { ok: true, eventId: event.id };
}

/**
 * Closes an event. Whatever is left over goes to the family/beneficiary
 * (recorded as the event's last expense); a shortfall is paid by the masjid
 * (recorded as a normal masjid expense). Members who have not paid still owe.
 */
export async function closeEventAction(_prev: EventActionState, formData: FormData): Promise<EventActionState> {
  const user = await requireStaff();
  assertCan(user.role, "collection:write");
  const masjidId = user.masjidId!;

  const eventId = String(formData.get("eventId") ?? "");
  const recipient = String(formData.get("recipient") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim() || null;

  const event = await prisma.collectionEvent.findFirst({
    where: { id: eventId, masjidId, status: EVENT_ACTIVE },
    include: { collectionDefinition: { select: { name: true, accountType: true } } },
  });
  if (!event) return { error: "notFound" };
  // Only money held for others (AMANAT) is settled on closing. For the
  // masjid's own money (general or a fund) the left-over or shortfall simply
  // stays in that account — writing an expense would count it twice.
  const settles = event.collectionDefinition.accountType === "AMANAT";

  const [collected, spent] = await Promise.all([
    prisma.paymentAllocation.aggregate({
      where: { duesPeriod: eventDuesWhere(event), payment: { status: "SUCCESS" } },
      _sum: { allocatedAmountPaise: true },
    }),
    prisma.expense.aggregate({
      where: { masjidId, collectionEventId: event.id, approvalStatus: { not: "REJECTED" } },
      _sum: { amountPaise: true },
    }),
  ]);
  const balance = (collected._sum.allocatedAmountPaise ?? 0) - (spent._sum.amountPaise ?? 0);
  if (settles && balance > 0 && recipient.length < 2) return { error: "recipient" };

  const today = parseIstDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()))!;
  const outcome = !settles ? "KEPT" : balance > 0 ? "PAYOUT" : balance < 0 ? "COVERED" : "EVEN";

  await prisma.$transaction(async (tx) => {
    if (settles && balance > 0) {
      await writeEventExpense(tx, {
        masjidId,
        userId: user.id,
        approved: true,
        category: event.name.slice(0, 60),
        payee: recipient,
        amountPaise: balance,
        date: today,
        description: `${CLOSING_MARK} ${note ?? ""}`.trim(),
        collectionDefinitionId: event.collectionDefinitionId,
        collectionEventId: event.id,
      });
    } else if (settles && balance < 0) {
      // Only the shortfall becomes the masjid's own expense.
      await writeEventExpense(tx, {
        masjidId,
        userId: user.id,
        approved: true,
        category: "इवेंट में मस्जिद की मदद",
        payee: event.name,
        amountPaise: -balance,
        date: today,
        description: `${CLOSING_MARK} ${note ?? ""}`.trim(),
        collectionDefinitionId: null,
        collectionEventId: event.id,
      });
    }
    await tx.collectionEvent.update({
      where: { id: event.id },
      data: {
        status: EVENT_CLOSED,
        closedAt: new Date(),
        closeOutcome: outcome,
        closeAmountPaise: settles ? Math.abs(balance) : balance,
        closeNote: [recipient, note].filter(Boolean).join(" · ") || null,
      },
    });
    await writeAudit(tx, {
      masjidId,
      actorUserId: user.id,
      action: "event.close",
      entityType: "CollectionEvent",
      entityId: event.id,
      after: { outcome, amountPaise: Math.abs(balance), recipient },
    });
  });

  revalidateEvents(event.id);
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  return { ok: true, eventId: event.id };
}
