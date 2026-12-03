import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import { eventNamesForDues } from "@/modules/events/events";

export type ReceiptData = Awaited<ReturnType<typeof loadReceipt>>;

/**
 * Loads a receipt with tenant + ownership checks.
 * Members may only load their own receipts.
 */
export async function loadReceipt(paymentId: string) {
  const user = await requireUser();
  if (!user.masjidId) return null;

  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, masjidId: user.masjidId },
    include: {
      donorMember: { select: { id: true, memberNo: true, fullName: true, phone: true } },
      enteredByUser: { select: { name: true } },
      allocations: {
        orderBy: { createdAt: "asc" },
        include: {
          collectionDefinition: { select: { name: true, frequency: true } },
          // The month/year shown on the receipt comes from the due it settled.
          duesPeriod: { select: { periodStart: true, periodEnd: true } },
          collectionEvent: { select: { startDate: true, applicableMonth: true, applicableYear: true } },
        },
      },
      masjid: {
        select: {
          name: true, address: true, phone: true, email: true,
          receiptPrefix: true, receiptFooter: true, logoUrl: true,
        },
      },
      receiptEvents: { orderBy: { createdAt: "desc" }, take: 20 },
      reversalFor: { select: { reason: true, createdAt: true } },
    },
  });

  if (!payment) return null;

  if (user.role === ROLES.MEMBER) {
    if (!user.memberId || payment.donorMemberId !== user.memberId) return null;
  }

  // Dues of a one-off event carry the event's name onto the receipt.
  const eventNames = await eventNamesForDues(
    user.masjidId,
    payment.allocations
      .filter((a) => a.duesPeriod)
      .map((a) => ({ collectionDefinitionId: a.collectionDefinitionId, periodStart: a.duesPeriod!.periodStart })),
  );
  const allocations = payment.allocations.map((a) => ({
    ...a,
    eventName: a.duesPeriod
      ? eventNames.get(`${a.collectionDefinitionId}|${a.duesPeriod.periodStart.getTime()}`) ?? null
      : null,
  }));

  return { ...payment, allocations };
}

export async function requireReceipt(paymentId: string) {
  const receipt = await loadReceipt(paymentId);
  if (!receipt) notFound();
  return receipt;
}
