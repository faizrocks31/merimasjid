import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePortalMember } from "@/modules/portal/queries";
import { eventNamesForDues } from "@/modules/events/events";
import { buildCategoryText, type PeriodLocale } from "@/modules/receipts/period-label";
import { formatPaise } from "@/lib/money";
import { receiptNoFromText } from "@/modules/receipts/whatsapp-text";

/**
 * Get member's in-app notifications.
 */
export async function getMemberNotifications(memberId: string, masjidId: string, limit = 50) {
  return prisma.notificationLog.findMany({
    where: {
      masjidId,
      recipient: memberId,
      channel: "IN_APP",
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

/**
 * Get unread notification count for member.
 */
export async function getUnreadNotificationCount(memberId: string, masjidId: string) {
  return prisma.notificationLog.count({
    where: {
      masjidId,
      recipient: memberId,
      channel: "IN_APP",
      readAt: null,
    },
  });
}

// Type for the notification list component
export type MemberNotification = {
  id: string;
  template: string;
  status: string;
  createdAt: string; // ISO string
  channel: string;
  title?: string;
  body?: string;
  readAt?: string | null;
  /** Payment notifications only: what the payment was for, e.g. "Monthly Chanda: जनवरी 2026". */
  purpose?: string;
  amountText?: string;
  receiptNo?: string;
  paymentId?: string;
};

/**
 * For "payment received" notifications, looks up the member's own payment by
 * its receipt number and returns what it was for, in the member's language.
 * Done at read time so older notifications (saved before the month/year was
 * part of the text) show it too.
 */
async function paymentDetailsByReceipt(memberId: string, masjidId: string, receiptNos: string[], locale: PeriodLocale) {
  const out = new Map<string, { purpose: string; amountText: string; paymentId: string }>();
  if (receiptNos.length === 0) return out;
  const payments = await prisma.payment.findMany({
    where: { masjidId, donorMemberId: memberId, receiptNo: { in: receiptNos } },
    select: {
      id: true,
      receiptNo: true,
      amountPaise: true,
      allocations: {
        orderBy: { createdAt: "asc" },
        select: {
          collectionDefinitionId: true,
          collectionDefinition: { select: { name: true, frequency: true } },
          duesPeriod: { select: { periodStart: true, periodEnd: true } },
          collectionEvent: { select: { startDate: true, applicableMonth: true, applicableYear: true } },
        },
      },
    },
  });
  const eventNames = await eventNamesForDues(
    masjidId,
    payments.flatMap((p) =>
      p.allocations
        .filter((a) => a.duesPeriod)
        .map((a) => ({ collectionDefinitionId: a.collectionDefinitionId, periodStart: a.duesPeriod!.periodStart })),
    ),
  );
  for (const p of payments) {
    const text = buildCategoryText(
      p.allocations.map((a) => ({
        ...a,
        eventName: a.duesPeriod ? eventNames.get(`${a.collectionDefinitionId}|${a.duesPeriod.periodStart.getTime()}`) ?? null : null,
      })),
      locale,
    );
    out.set(p.receiptNo, { purpose: text === "—" ? "" : text, amountText: formatPaise(p.amountPaise), paymentId: p.id });
  }
  return out;
}

/**
 * Get member's in-app notifications formatted for the UI.
 */
export async function getMemberNotificationsUI(
  memberId: string,
  masjidId: string,
  locale: PeriodLocale = "hi",
  limit = 50,
): Promise<MemberNotification[]> {
  const notifications = await getMemberNotifications(memberId, masjidId, limit);
  const receiptOf = new Map<string, string>();
  for (const n of notifications) {
    if (n.template !== "payment_received") continue;
    const no = receiptNoFromText(n.body) ?? receiptNoFromText(n.title);
    if (no) receiptOf.set(n.id, no);
  }
  const details = await paymentDetailsByReceipt(memberId, masjidId, [...new Set(receiptOf.values())], locale);
  return notifications.map((n) => ({
    ...(receiptOf.has(n.id) && details.has(receiptOf.get(n.id)!)
      ? { receiptNo: receiptOf.get(n.id)!, ...details.get(receiptOf.get(n.id)!)! }
      : {}),
    id: n.id,
    template: n.template,
    status: n.status,
    createdAt: n.createdAt.toISOString(),
    channel: n.channel,
    title: n.title ?? getNotificationTitle(n.template),
    body: n.body ?? undefined,
    readAt: n.readAt?.toISOString() ?? null,
  }));
}

function getNotificationTitle(template: string): string {
  switch (template) {
    case "payment_received":
      return "Payment Received";
    case "dues_reminder":
      return "Due Reminder";
    case "announcement":
      return "Announcement";
    case "expense_approved":
      return "Expense Approved";
    default:
      return "Notification";
  }
}