/**
 * Year filter for the member portal's receipts page.
 *
 * A receipt belongs to the year of the due it pays for (the due's period start,
 * or the event's applicable year). A receipt that settles dues of several years
 * is listed under each of them. A receipt with no due behind it (an advance, a
 * donation) falls back to its payment date. Years are read in India time.
 */

const yearFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric" });

export function istYear(date: Date): number {
  return Number(yearFmt.format(date));
}

interface ReceiptAllocation {
  duesPeriod?: { periodStart: Date } | null;
  collectionEvent?: { startDate: Date | null; applicableYear: number | null } | null;
}

export function receiptYears(payment: { paymentDate: Date; allocations: ReceiptAllocation[] }): number[] {
  const years = new Set<number>();
  for (const a of payment.allocations) {
    if (a.duesPeriod) years.add(istYear(a.duesPeriod.periodStart));
    else if (a.collectionEvent?.applicableYear) years.add(a.collectionEvent.applicableYear);
    else if (a.collectionEvent?.startDate) years.add(istYear(a.collectionEvent.startDate));
  }
  if (years.size === 0) years.add(istYear(payment.paymentDate));
  return [...years].sort((a, b) => a - b);
}

/** The ?year= value if it is one of the offered years, else null (meaning ALL). */
export function parseYearParam(raw: string | string[] | undefined, offered: number[]): number | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v || !/^\d{4}$/.test(v)) return null;
  const n = Number(v);
  return offered.includes(n) ? n : null;
}
