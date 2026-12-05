/**
 * Receipt "आवंटन श्रेणी" text: each collection's name with the months or
 * years the payment settled, e.g. "Monthly Chanda: जनवरी 2026, फ़रवरी 2026"
 * or "Milad-un-Nabi 2026". The receipt is always Hindi; the member portal
 * passes its own language for the month names.
 */

export type PeriodLocale = "hi" | "en" | "ur";

const MONTHS: Record<PeriodLocale, string[]> = {
  hi: [
    "जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून",
    "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर",
  ],
  en: [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ],
  ur: [
    "جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون",
    "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر",
  ],
};

export type ReceiptAllocation = {
  /** Name of the one-off event the due belongs to, if any. */
  eventName?: string | null;
  collectionDefinition: { name: string; frequency?: string | null };
  duesPeriod?: { periodStart: Date; periodEnd: Date } | null;
  collectionEvent?: {
    startDate: Date;
    applicableMonth: number | null;
    applicableYear: number | null;
  } | null;
};

/** Year and month (0-11) of a date as seen in India. */
function istYearMonth(d: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
  }).formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month") - 1 };
}

/** Month index since year 0, so consecutive months differ by exactly 1. */
type MonthKey = number;
const toKey = (year: number, month: number): MonthKey => year * 12 + month;

/** "जनवरी 2026, फ़रवरी 2026"; three or more months in a row become a range. */
function formatMonths(keys: MonthKey[], locale: PeriodLocale = "hi"): string {
  const names = MONTHS[locale] ?? MONTHS.hi;
  const monthName = (k: MonthKey) => `${names[k % 12]} ${Math.floor(k / 12)}`;
  const sorted = [...new Set(keys)].sort((a, b) => a - b);
  const out: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    if (j - i >= 2) {
      const from = sorted[i], to = sorted[j];
      const sameYear = Math.floor(from / 12) === Math.floor(to / 12);
      out.push(sameYear ? `${names[from % 12]}–${monthName(to)}` : `${monthName(from)} – ${monthName(to)}`);
    } else {
      for (let k = i; k <= j; k++) out.push(monthName(sorted[k]));
    }
    i = j + 1;
  }
  return out.join(", ");
}

/** What a single allocation covers: a month key, a year, or nothing known. */
function periodOf(a: ReceiptAllocation): { month?: MonthKey; year?: number } | null {
  const monthly = a.collectionDefinition.frequency !== "ANNUAL"
    && a.collectionDefinition.frequency !== "EVENT_BASED"
    && a.collectionDefinition.frequency !== "ONE_TIME";

  if (a.duesPeriod) {
    const { periodStart, periodEnd } = a.duesPeriod;
    if (monthly) {
      const { year, month } = istYearMonth(periodStart);
      return { month: toKey(year, month) };
    }
    // Older yearly dues were saved with a start a few hours before 1 Jan
    // (e.g. 2026-12-31T00:00Z for the 2027 period), so read the year from the
    // middle of the period instead of its first instant.
    const mid = new Date((periodStart.getTime() + periodEnd.getTime()) / 2);
    return { year: istYearMonth(mid).year };
  }
  if (a.collectionEvent) {
    const ev = a.collectionEvent;
    if (ev.applicableYear && ev.applicableMonth && monthly) {
      return { month: toKey(ev.applicableYear, ev.applicableMonth - 1) };
    }
    return { year: ev.applicableYear ?? istYearMonth(ev.startDate).year };
  }
  return null;
}

export function buildCategoryText(allocations: ReceiptAllocation[], locale: PeriodLocale = "hi"): string {
  const groups = new Map<string, { months: MonthKey[]; years: number[] }>();
  for (const a of allocations) {
    if (a.eventName) {
      // An event's own name says it all, e.g. "तामीर फ़ंड — नई छत".
      groups.set(a.eventName, groups.get(a.eventName) ?? { months: [], years: [] });
      continue;
    }
    const name = a.collectionDefinition.name;
    const g = groups.get(name) ?? { months: [], years: [] };
    groups.set(name, g);
    const p = periodOf(a);
    if (p?.month !== undefined) g.months.push(p.month);
    if (p?.year !== undefined) g.years.push(p.year);
  }

  const parts = [...groups].map(([name, g]) => {
    if (g.months.length > 0) return `${name}: ${formatMonths(g.months, locale)}`;
    if (g.years.length > 0) return `${name} ${[...new Set(g.years)].sort().join(", ")}`;
    return name;
  });
  return parts.join("; ") || "—";
}

/**
 * Just the month or year a single due covers, e.g. "जनवरी 2026" for a monthly
 * due or "2026" for a yearly one. Empty when it cannot be told.
 */
export function duePeriodLabel(
  due: { periodStart: Date; periodEnd: Date; frequency?: string | null },
  locale: PeriodLocale = "hi",
): string {
  const p = periodOf({
    collectionDefinition: { name: "", frequency: due.frequency },
    duesPeriod: { periodStart: due.periodStart, periodEnd: due.periodEnd },
  });
  if (p?.month !== undefined) return formatMonths([p.month], locale);
  if (p?.year !== undefined) return String(p.year);
  return "";
}
