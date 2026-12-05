import { prisma } from "@/lib/db";
import { addMonths, istParts, monthPeriod, addWeeks, addDays, startOfDay, endOfDay, parseISODate } from "@/lib/dates";
import { COLLECTION_FREQUENCY, DUE_GENERATION, MEMBER_ASSIGNMENT, SETTLEMENT_POLICY, FREQUENCIES } from "@/lib/constants";
import { writeAudit } from "@/modules/audit/write";
import { slotsPerYear, slotPeriod, slotOfPeriod, slotsInRange, slotKey, type Slot } from "@/lib/dues-slots";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Number of months covered by one period for a frequency.
 */
export function monthsPerPeriod(frequency: string): number {
  switch (frequency) {
    case COLLECTION_FREQUENCY.MONTHLY:
    case FREQUENCIES.MONTHLY:
      return 1;
    case COLLECTION_FREQUENCY.QUARTERLY:
      return 3;
    case COLLECTION_FREQUENCY.SEMI_ANNUAL:
    case FREQUENCIES.SEMI_ANNUAL:
      return 6;
    case COLLECTION_FREQUENCY.ANNUAL:
    case FREQUENCIES.ANNUAL:
      return 12;
    case COLLECTION_FREQUENCY.WEEKLY:
      return 0; // handled specially
    case COLLECTION_FREQUENCY.ONE_TIME:
    case FREQUENCIES.ONE_TIME:
      return 0;
    default:
      return 1;
  }
}

interface DefinitionLike {
  id: string;
  masjidId: string;
  frequency: string;
  amountType: string;
  defaultAmountPaise: number | null;
  memberAssignment: string;
  dueGeneration: string;
  settlementPolicy: string;
}

/** Day of the month every generated due falls on, and grace days after it. */
export const DEFAULT_DUE_DAY = 10;
export const DEFAULT_GRACE_DAYS = 0;

interface MemberLike {
  id: string;
  masjidId: string;
  fullName: string;
  memberNo: string;
  status?: string;
}

/**
 * Builds the period boundaries for a collection definition up to `horizon`.
 * Supports all frequencies: WEEKLY, MONTHLY, QUARTERLY, SEMI_ANNUAL, ANNUAL, EVENT_BASED, ONE_TIME.
 */
export function buildPeriods(
  definition: DefinitionLike,
  horizon: Date = addMonths(new Date(), 12),
  defaultDueDay = 10,
  defaultGraceDays = 0,
  fromDate?: Date,
): Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> {
  const out: Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> = [];

  // EVENT_BASED and ONE_TIME don't auto-generate periods via this function
  if (definition.frequency === COLLECTION_FREQUENCY.EVENT_BASED || definition.frequency === COLLECTION_FREQUENCY.ONE_TIME) {
    return out;
  }

  const amountPaise = definition.defaultAmountPaise ?? 0;
  if (amountPaise <= 0) return out;

  const step = monthsPerPeriod(definition.frequency);
  if (step === 0) return out; // WEEKLY handled separately below

  const limit = horizon;

  // Start from fromDate if provided, otherwise from today
  let cursor = fromDate ? startOfDay(new Date(fromDate)) : startOfDay(new Date());
  let guard = 0;
  while (cursor <= limit && guard < 240) {
    guard++;
    const startParts = istParts(cursor);
    const { start } = monthPeriod(startParts.year, startParts.month);

    // Period spans `step` months from the start month
    const spanEnd = addMonths(start, step);
    spanEnd.setUTCDate(spanEnd.getUTCDate() - 1);
    spanEnd.setUTCHours(23, 59, 59, 999);

    const dueDay = Math.min(defaultDueDay, 28);
    const dueDate = new Date(
      Date.UTC(startParts.year, startParts.month - 1, dueDay) -
        5.5 * 60 * 60 * 1000 + // Convert to IST
        defaultGraceDays * 86400000,
    );

    out.push({
      periodStart: start,
      periodEnd: spanEnd,
      dueDate,
      expectedAmountPaise: amountPaise,
    });

    cursor = addMonths(start, step);
  }
  return out;
}

/**
 * Builds weekly periods for a collection definition.
 */
export function buildWeeklyPeriods(
  definition: DefinitionLike,
  horizon: Date = addMonths(new Date(), 12),
  defaultDueDay = 10,
  defaultGraceDays = 0,
): Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> {
  const out: Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> = [];
  const amountPaise = definition.defaultAmountPaise ?? 0;
  if (amountPaise <= 0) return out;

  // Start from the Monday of the current week
  let cursor = startOfDay(new Date());
  const dayOfWeek = cursor.getDay(); // 0 = Sunday
  const daysToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  cursor.setDate(cursor.getDate() + daysToMonday);
  cursor.setUTCHours(0, 0, 0, 0);

  let guard = 0;
  while (cursor <= horizon && guard < 240) {
    guard++;
    const periodStart = new Date(cursor);
    const periodEnd = new Date(cursor);
    periodEnd.setDate(periodEnd.getDate() + 6);
    periodEnd.setUTCHours(23, 59, 59, 999);

    // Due date is defaultDueDay days from period start + grace days
    const dueDate = new Date(periodStart);
    dueDate.setDate(dueDate.getDate() + defaultDueDay + defaultGraceDays);

    out.push({
      periodStart,
      periodEnd,
      dueDate,
      expectedAmountPaise: amountPaise,
    });

    cursor.setDate(cursor.getDate() + 7);
  }
  return out;
}

/**
 * Builds quarterly periods for a collection definition.
 * Aligns to calendar quarters: Q1=Jan-Mar, Q2=Apr-Jun, Q3=Jul-Sep, Q4=Oct-Dec
 */
export function buildQuarterlyPeriods(
  definition: DefinitionLike,
  horizon: Date = addMonths(new Date(), 12),
  defaultDueDay = 10,
  defaultGraceDays = 0,
): Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> {
  const out: Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> = [];
  const amountPaise = definition.defaultAmountPaise ?? 0;
  if (amountPaise <= 0) return out;

  let cursor = startOfDay(new Date());
  // Align to start of current quarter
  const quarterStartMonth = Math.floor(cursor.getMonth() / 3) * 3;
  cursor = new Date(cursor.getFullYear(), quarterStartMonth, 1);
  cursor.setUTCHours(0, 0, 0, 0);

  let guard = 0;
  while (cursor <= horizon && guard < 240) {
    guard++;
    const periodStart = new Date(cursor);
    const periodEnd = new Date(cursor);
    periodEnd.setMonth(periodEnd.getMonth() + 2); // 3 months
    periodEnd.setDate(periodEnd.getDate() - 1);
    periodEnd.setUTCHours(23, 59, 59, 999);

    const dueDate = new Date(periodStart);
    dueDate.setDate(dueDate.getDate() + defaultDueDay + defaultGraceDays);

    out.push({
      periodStart,
      periodEnd,
      dueDate,
      expectedAmountPaise: amountPaise,
    });

    cursor.setMonth(cursor.getMonth() + 3);
  }
  return out;
}

/**
 * Builds semi-annual periods for a collection definition.
 * Aligns to half-years: H1=Jan-Jun, H2=Jul-Dec
 */
export function buildSemiAnnualPeriods(
  definition: DefinitionLike,
  horizon: Date = addMonths(new Date(), 12),
  defaultDueDay = 10,
  defaultGraceDays = 0,
): Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> {
  const out: Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> = [];
  const amountPaise = definition.defaultAmountPaise ?? 0;
  if (amountPaise <= 0) return out;

  let cursor = startOfDay(new Date());
  // Align to start of current half-year
  const halfStartMonth = cursor.getMonth() < 6 ? 0 : 6;
  cursor = new Date(cursor.getFullYear(), halfStartMonth, 1);
  cursor.setUTCHours(0, 0, 0, 0);

  let guard = 0;
  while (cursor <= horizon && guard < 240) {
    guard++;
    const periodStart = new Date(cursor);
    const periodEnd = new Date(cursor);
    periodEnd.setMonth(periodEnd.getMonth() + 5); // 6 months
    periodEnd.setDate(periodEnd.getDate() - 1);
    periodEnd.setUTCHours(23, 59, 59, 999);

    const dueDate = new Date(periodStart);
    dueDate.setDate(dueDate.getDate() + defaultDueDay + defaultGraceDays);

    out.push({
      periodStart,
      periodEnd,
      dueDate,
      expectedAmountPaise: amountPaise,
    });

    cursor.setMonth(cursor.getMonth() + 6);
  }
  return out;
}

/**
 * Builds annual periods for a collection definition.
 * Aligns to calendar year: Jan-Dec
 */
export function buildAnnualPeriods(
  definition: DefinitionLike,
  horizon: Date = addMonths(new Date(), 12),
  defaultDueDay = 10,
  defaultGraceDays = 0,
): Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> {
  const out: Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> = [];
  const amountPaise = definition.defaultAmountPaise ?? 0;
  if (amountPaise <= 0) return out;

  let cursor = startOfDay(new Date());
  // Align to start of current year
  cursor = new Date(cursor.getFullYear(), 0, 1);
  cursor.setUTCHours(0, 0, 0, 0);

  let guard = 0;
  while (cursor <= horizon && guard < 240) {
    guard++;
    const periodStart = new Date(cursor);
    const periodEnd = new Date(cursor);
    periodEnd.setMonth(periodEnd.getMonth() + 11); // 12 months
    periodEnd.setDate(periodEnd.getDate() - 1);
    periodEnd.setUTCHours(23, 59, 59, 999);

    const dueDate = new Date(periodStart);
    dueDate.setDate(dueDate.getDate() + defaultDueDay + defaultGraceDays);

    out.push({
      periodStart,
      periodEnd,
      dueDate,
      expectedAmountPaise: amountPaise,
    });

    cursor.setFullYear(cursor.getFullYear() + 1);
  }
  return out;
}

/**
 * Generates all period types based on frequency.
 */
export function buildAllPeriods(
  definition: DefinitionLike,
  horizon: Date = addMonths(new Date(), 12),
  defaultDueDay = 10,
  defaultGraceDays = 0,
  fromDate?: Date,
): Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }> {
  switch (definition.frequency) {
    case COLLECTION_FREQUENCY.WEEKLY:
      return buildWeeklyPeriods(definition, horizon, defaultDueDay, defaultGraceDays);
    case COLLECTION_FREQUENCY.MONTHLY:
      return buildPeriods(definition, horizon, defaultDueDay, defaultGraceDays, fromDate);
    case COLLECTION_FREQUENCY.QUARTERLY:
      return buildQuarterlyPeriods(definition, horizon, defaultDueDay, defaultGraceDays);
    case COLLECTION_FREQUENCY.SEMI_ANNUAL:
      return buildSemiAnnualPeriods(definition, horizon, defaultDueDay, defaultGraceDays);
    case COLLECTION_FREQUENCY.ANNUAL:
      return buildAnnualPeriods(definition, horizon, defaultDueDay, defaultGraceDays);
    case COLLECTION_FREQUENCY.EVENT_BASED:
    case COLLECTION_FREQUENCY.ONE_TIME:
    default:
      return [];
  }
}

export interface GenerationOptions {
  startDate: Date;
  endDate: Date;
  memberIds?: string[];        // For SELECTED assignment
  skipExisting?: boolean;      // Default true
  forceRegenerate?: boolean;   // Admin override
  actorUserId?: string | null; // Actor user ID for audit log (optional, defaults to null for system)
}

/**
 * Result of dues generation for a category.
 */
export interface GenerationResult {
  created: number;
  skipped: number;
  errors: string[];
}

/**
 * Jumma is collected as one total per Friday through its own workflow, never as
 * per-member dues, so it can not be generated here.
 */
export const JUMMA_BASE_CATEGORY_CODE = "JUMMA";
export const JUMMA_DEFINITION_NAME = "Jumma Collection";
export const JUMMA_NOT_GENERATED_ERROR = "Jumma is collected on its own page; dues are not generated for it.";

export function isJummaDefinition(def: { name?: string | null; baseCategory?: { code: string } | null }): boolean {
  return def.baseCategory?.code === JUMMA_BASE_CATEGORY_CODE || def.name === JUMMA_DEFINITION_NAME;
}

/**
 * Core engine: generates dues periods for all eligible members of a collection definition.
 * 5-step workflow:
 * 1. Validate definition and settings
 * 2. Determine eligible members based on memberAssignment and ACTIVE status
 * 3. Build period boundaries for all 7 frequencies
 * 4. Check ADMIN/AUTOMATIC mode - ADMIN requires forceRegenerate
 * 5. Batch insert with idempotency (P2002) using unique constraint
 */
export async function generateDuesForCategory(
  masjidId: string,
  categoryId: string,
  options: GenerationOptions
): Promise<GenerationResult> {
  const definition = await prisma.collectionDefinition.findFirst({
    where: { id: categoryId, masjidId },
    include: { baseCategory: { select: { code: true } } },
  });
  if (!definition) {
    return { created: 0, skipped: 0, errors: ["Collection definition not found"] };
  }
  if (isJummaDefinition(definition)) {
    return { created: 0, skipped: 0, errors: [JUMMA_NOT_GENERATED_ERROR] };
  }

  // Check dueGeneration mode - ADMIN means manual only (unless forceRegenerate)
  if (definition.dueGeneration === DUE_GENERATION.ADMIN && !options.forceRegenerate) {
    return { created: 0, skipped: 0, errors: ["Category is in Admin mode; use forceRegenerate to override"] };
  }

  if (!definition.defaultAmountPaise || definition.defaultAmountPaise <= 0) {
    return { created: 0, skipped: 0, errors: ["Category has no default amount configured"] };
  }

  // Calendar frequencies (monthly … yearly) go through the slot engine,
  // which checks existing dues per member and month/year, so a period is
  // never created twice even when old rows have slightly different dates.
  if (slotsPerYear(definition.frequency) > 0) {
    const from = new Date(`${options.startDate.toISOString().split("T")[0]}T00:00:00+05:30`);
    const to = new Date(`${options.endDate.toISOString().split("T")[0]}T00:00:00+05:30`);
    const slots = slotsInRange(definition.frequency, from, to);
    if (slots.length === 0) {
      return { created: 0, skipped: 0, errors: ["No periods in the specified date range"] };
    }
    return generateDuesForSlots(masjidId, categoryId, {
      slots,
      memberIds: options.memberIds,
      actorUserId: options.actorUserId,
    });
  }

  const members = await resolveTargetMembers(definition, masjidId, options.memberIds);
  if (members === null) {
    return { created: 0, skipped: 0, errors: ["Some members not found or inactive in this masjid"] };
  }

  if (members.length === 0) {
    return { created: 0, skipped: 0, errors: ["No eligible ACTIVE members found"] };
  }

  // Build periods for the date range
  const horizon = options.endDate;
  // A collection has no due-day setting of its own (no such column): every
  // due falls on DEFAULT_DUE_DAY with no grace days.
  const defaultDueDay = DEFAULT_DUE_DAY;
  const defaultGraceDays = DEFAULT_GRACE_DAYS;
  const periods = buildAllPeriods(definition, horizon, defaultDueDay, defaultGraceDays, options.startDate);


  // Filter periods to the requested range
  // Convert options.startDate/endDate (naive UTC dates) to IST midnight for proper comparison
  // periodStart is generated at IST midnight, so we compare in IST timezone
  const startDateIst = options.startDate
    ? new Date(`${options.startDate.toISOString().split("T")[0]}T00:00:00+05:30`)
    : options.startDate;
  const endDateIst = options.endDate
    ? new Date(`${options.endDate.toISOString().split("T")[0]}T00:00:00+05:30`)
    : options.endDate;

  const filteredPeriods = periods.filter(p =>
    p.periodStart >= startDateIst && p.periodStart <= endDateIst
  );


  if (filteredPeriods.length === 0) {
    return { created: 0, skipped: 0, errors: ["No periods in the specified date range"] };
  }

  let totalCreated = 0;
  let totalSkipped = 0;
  const errors: string[] = [];

  // Process in batches to avoid timeout
  const batchSize = 500;
  for (let i = 0; i < members.length; i += batchSize) {
    const batch = members.slice(i, i + batchSize);

    try {
      // One INSERT ... ON CONFLICT DO NOTHING per batch instead of one INSERT
      // per member per period. Existing periods (the unique
      // collectionDefinitionId+memberId+periodStart+periodEnd key) are skipped.
      // This also avoids the old per-row P2002 catch, which left the Postgres
      // transaction aborted after the first duplicate.
      const rows = batch.flatMap((member) =>
        filteredPeriods.map((period) => ({
          masjidId,
          collectionDefinitionId: definition.id,
          memberId: member.id,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          dueDate: period.dueDate,
          expectedAmountPaise: period.expectedAmountPaise,
          status: "PENDING",
        })),
      );
      const inserted = await prisma.duesPeriod.createMany({ data: rows, skipDuplicates: true });
      const result = { created: inserted.count, skipped: rows.length - inserted.count };

      totalCreated += result.created;
      totalSkipped += result.skipped;
    } catch (err) {
      console.error(`Batch generation failed for members ${i}-${i + batchSize}:`, err);
      errors.push(`Batch ${i / batchSize + 1}: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  }

  // Audit log
  await prisma.$transaction(async (tx) => {
    await writeAudit(tx, {
      masjidId,
      actorUserId: options.actorUserId ?? null, // null for system/cron jobs, valid user ID for admin actions
      action: "dues.generate.category",
      entityType: "DuesPeriod",
      entityId: definition.id,
      after: {
        categoryId: definition.id,
        categoryName: definition.name,
        created: totalCreated,
        skipped: totalSkipped,
        dateRange: { start: options.startDate.toISOString(), end: options.endDate.toISOString() },
      },
    });
  });

  return { created: totalCreated, skipped: totalSkipped, errors };
}

/**
 * Members a generation applies to. Members picked explicitly always win;
 * otherwise the collection's own setting decides (all ACTIVE members, or the
 * members assigned to it). Returns null when a picked member is not ACTIVE
 * in this masjid.
 */
async function resolveTargetMembers(
  definition: { id: string; memberAssignment: string },
  masjidId: string,
  memberIds?: string[],
): Promise<MemberLike[] | null> {
  if (memberIds && memberIds.length > 0) {
    const members = await prisma.member.findMany({
      where: { id: { in: memberIds }, masjidId, status: "ACTIVE" },
      select: { id: true, masjidId: true, fullName: true, memberNo: true },
    });
    return members.length === new Set(memberIds).size ? members : null;
  }
  if (definition.memberAssignment === MEMBER_ASSIGNMENT.SELECTED) {
    const assignments = await prisma.collectionEventAssignment.findMany({
      where: { event: { collectionDefinitionId: definition.id, masjidId } },
      include: { member: { select: { id: true, masjidId: true, fullName: true, memberNo: true, status: true } } },
      distinct: ["memberId"],
    });
    return assignments.map((a) => a.member).filter((m) => m.status === "ACTIVE");
  }
  return prisma.member.findMany({
    where: { masjidId, status: "ACTIVE" },
    select: { id: true, masjidId: true, fullName: true, memberNo: true },
  });
}

/** Existing dues of a collection, as member → set of slot keys. */
async function existingSlotsByMember(
  masjidId: string,
  definition: { id: string; frequency: string },
  memberIds: string[],
  years: number[],
): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  if (memberIds.length === 0 || years.length === 0) return out;
  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  // One day of slack on both sides catches rows saved a few hours off.
  const rows = await prisma.duesPeriod.findMany({
    where: {
      masjidId,
      collectionDefinitionId: definition.id,
      memberId: { in: memberIds },
      periodStart: {
        gte: new Date(slotPeriod("ANNUAL", { year: minYear, index: 0 }).periodStart.getTime() - 86400000),
        lt: new Date(slotPeriod("ANNUAL", { year: maxYear, index: 0 }).periodEnd.getTime() + 86400000),
      },
    },
    select: { memberId: true, periodStart: true, periodEnd: true },
  });
  for (const r of rows) {
    const slot = slotOfPeriod(definition.frequency, r.periodStart, r.periodEnd);
    if (!slot) continue;
    const set = out.get(r.memberId) ?? new Set<string>();
    set.add(slotKey(slot));
    out.set(r.memberId, set);
  }
  return out;
}

export type SlotStatus = {
  totalMembers: number;
  /** slot key → how many of the target members already have that due */
  existing: Record<string, number>;
};

/** For the wizard: how many target members already have each month/year. */
export async function getDueSlotStatus(
  masjidId: string,
  categoryId: string,
  years: number[],
  memberIds?: string[],
): Promise<SlotStatus> {
  const definition = await prisma.collectionDefinition.findFirst({ where: { id: categoryId, masjidId } });
  if (!definition) throw new Error("Collection definition not found");
  const members = (await resolveTargetMembers(definition, masjidId, memberIds)) ?? [];
  const byMember = await existingSlotsByMember(masjidId, definition, members.map((m) => m.id), years);
  const existing: Record<string, number> = {};
  for (const set of byMember.values()) {
    for (const key of set) existing[key] = (existing[key] ?? 0) + 1;
  }
  return { totalMembers: members.length, existing };
}

/**
 * Creates the dues for the chosen months/years and members, skipping every
 * member who already has that month/year.
 */
export async function generateDuesForSlots(
  masjidId: string,
  categoryId: string,
  options: {
    slots: Slot[];
    memberIds?: string[];
    /** Yearly collections only: last date to pay. Default 31 December. */
    annualDueDate?: Date | null;
    actorUserId?: string | null;
  },
): Promise<GenerationResult> {
  const definition = await prisma.collectionDefinition.findFirst({
    where: { id: categoryId, masjidId },
    include: { baseCategory: { select: { code: true } } },
  });
  if (!definition) return { created: 0, skipped: 0, errors: ["Collection definition not found"] };
  if (isJummaDefinition(definition)) return { created: 0, skipped: 0, errors: [JUMMA_NOT_GENERATED_ERROR] };
  if (slotsPerYear(definition.frequency) === 0) {
    return { created: 0, skipped: 0, errors: ["This collection is not generated by month or year"] };
  }
  if (!definition.defaultAmountPaise || definition.defaultAmountPaise <= 0) {
    return { created: 0, skipped: 0, errors: ["Category has no default amount configured"] };
  }
  const slots = [...new Map(options.slots.map((s) => [slotKey(s), s])).values()];
  if (slots.length === 0) return { created: 0, skipped: 0, errors: ["No month or year selected"] };

  const members = await resolveTargetMembers(definition, masjidId, options.memberIds);
  if (members === null) {
    return { created: 0, skipped: 0, errors: ["Some members not found or inactive in this masjid"] };
  }
  if (members.length === 0) {
    return { created: 0, skipped: 0, errors: ["No eligible ACTIVE members found"] };
  }

  const existing = await existingSlotsByMember(
    masjidId,
    definition,
    members.map((m) => m.id),
    slots.map((s) => s.year),
  );

  const settings = definition as { defaultDueDay?: number | null; defaultGraceDays?: number | null };
  const rows = [];
  let skipped = 0;
  for (const slot of slots) {
    const period = slotPeriod(definition.frequency, slot, {
      dueDay: settings.defaultDueDay ?? 10,
      graceDays: settings.defaultGraceDays ?? 0,
      annualDueDate: options.annualDueDate,
    });
    for (const m of members) {
      if (existing.get(m.id)?.has(slotKey(slot))) {
        skipped++;
        continue;
      }
      rows.push({
        masjidId,
        collectionDefinitionId: definition.id,
        memberId: m.id,
        ...period,
        expectedAmountPaise: definition.defaultAmountPaise,
        status: "PENDING",
      });
    }
  }

  let created = 0;
  const errors: string[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500);
    try {
      const res = await prisma.duesPeriod.createMany({ data: batch, skipDuplicates: true });
      created += res.count;
      skipped += batch.length - res.count;
    } catch (err) {
      console.error("[dues] slot generation batch failed", err);
      errors.push(err instanceof Error ? err.message : "Unknown error");
    }
  }

  await prisma.$transaction(async (tx) => {
    await writeAudit(tx, {
      masjidId,
      actorUserId: options.actorUserId ?? null,
      action: "dues.generate.category",
      entityType: "DuesPeriod",
      entityId: definition.id,
      after: {
        categoryId: definition.id,
        categoryName: definition.name,
        created,
        skipped,
        slots: slots.map(slotKey),
        memberCount: members.length,
      },
    });
  });

  return { created, skipped, errors };
}

/**
 * Generates dues for a specific member (e.g., when new member joins).
 */
export async function generateDuesForMember(
  masjidId: string,
  categoryId: string,
  memberId: string,
  startDate: Date,
  endDate: Date
): Promise<number> {
  const result = await generateDuesForCategory(masjidId, categoryId, {
    startDate,
    endDate,
    memberIds: [memberId],
    forceRegenerate: true,
  });
  return result.created;
}

/**
 * Generates dues for all categories with dueGeneration = AUTOMATIC.
 * Called by cron job - generates for next 30 days.
 * Returns result with per-category breakdown.
 */
export interface AutomaticGenerationResult {
  categoryId: string;
  categoryName: string;
  created: number;
  skipped: number;
  errors: string[];
}

export async function generateAllAutomaticDues(masjidId: string): Promise<{
  categories: AutomaticGenerationResult[];
  totalCreated: number;
  totalSkipped: number;
  totalErrors: number;
}> {
  const definitions = await prisma.collectionDefinition.findMany({
    where: {
      masjidId,
      active: true,
      dueGeneration: DUE_GENERATION.AUTOMATIC,
      defaultAmountPaise: { gt: 0 },
    },
  });

  const results: AutomaticGenerationResult[] = [];
  let totalCreated = 0;
  let totalSkipped = 0;
  let totalErrors = 0;

  // Generate for next 30 days (matching cron frequency)
  const horizon = addMonths(new Date(), 1);
  const startDate = new Date();

  for (const def of definitions) {
    try {
      const result = await generateDuesForCategory(masjidId, def.id, {
        startDate,
        endDate: horizon,
        forceRegenerate: false,
      });
      results.push({
        categoryId: def.id,
        categoryName: def.name,
        created: result.created,
        skipped: result.skipped,
        errors: result.errors,
      });
      totalCreated += result.created;
      totalSkipped += result.skipped;
      totalErrors += result.errors.length;
    } catch (err) {
      const errorMsg = `${def.name}: ${err instanceof Error ? err.message : "Unknown error"}`;
      results.push({
        categoryId: def.id,
        categoryName: def.name,
        created: 0,
        skipped: 0,
        errors: [errorMsg],
      });
      totalErrors++;
    }
  }

  return { categories: results, totalCreated, totalSkipped, totalErrors };
}

/**
 * Preview what dues would be generated without actually creating them.
 * Returns a summary of periods per member.
 */
export async function previewDuesGeneration(
  masjidId: string,
  categoryId: string,
  startDate: Date,
  endDate: Date,
  memberIds?: string[]
): Promise<{
  definition: DefinitionLike;
  periods: Array<{ periodStart: Date; periodEnd: Date; dueDate: Date; expectedAmountPaise: number }>;
  members: MemberLike[];
  totalPeriods: number;
  totalMembers: number;
}> {
  const definition = await prisma.collectionDefinition.findFirst({
    where: { id: categoryId, masjidId },
  });
  if (!definition) {
    throw new Error("Collection definition not found");
  }

  if (!definition.defaultAmountPaise || definition.defaultAmountPaise <= 0) {
    throw new Error("Category has no default amount configured");
  }

  // Get target members (same logic as generateDuesForCategory)
  let members: MemberLike[];
  if (definition.memberAssignment === MEMBER_ASSIGNMENT.SELECTED && memberIds && memberIds.length > 0) {
    members = await prisma.member.findMany({
      where: { id: { in: memberIds }, masjidId, status: "ACTIVE" },
      select: { id: true, masjidId: true, fullName: true, memberNo: true },
    });
  } else if (definition.memberAssignment === MEMBER_ASSIGNMENT.SELECTED) {
    const assignments = await prisma.collectionEventAssignment.findMany({
      where: { event: { collectionDefinitionId: definition.id, masjidId } },
      include: { member: { select: { id: true, masjidId: true, fullName: true, memberNo: true, status: true } } },
      distinct: ["memberId"],
    });
    members = assignments.map(a => a.member).filter(m => m.status === "ACTIVE");
  } else {
    members = await prisma.member.findMany({
      where: { masjidId, status: "ACTIVE" },
      select: { id: true, masjidId: true, fullName: true, memberNo: true },
    });
  }

  const horizon = endDate;
  const defaultDueDay = DEFAULT_DUE_DAY;
  const defaultGraceDays = DEFAULT_GRACE_DAYS;
  const periods = buildAllPeriods(definition, horizon, defaultDueDay, defaultGraceDays);
  const filteredPeriods = periods.filter(p =>
    p.periodStart >= startDate && p.periodStart <= endDate
  );

  return {
    definition,
    periods: filteredPeriods,
    members,
    totalPeriods: filteredPeriods.length * members.length,
    totalMembers: members.length,
  };
}

/**
 * Assigns members to a collection definition (for SELECTED memberAssignment mode).
 * Creates CollectionEventAssignment entries for existing events.
 */
export async function assignMembersToCategory(
  masjidId: string,
  categoryId: string,
  memberIds: string[],
  expectedAmountPaise: number
): Promise<number> {
  const definition = await prisma.collectionDefinition.findFirst({
    where: { id: categoryId, masjidId },
  });
  if (!definition) throw new Error("Collection definition not found");

  if (definition.memberAssignment !== MEMBER_ASSIGNMENT.SELECTED) {
    throw new Error("Member assignment only applies to SELECTED mode");
  }

  // Get all events for this category
  const events = await prisma.collectionEvent.findMany({
    where: { collectionDefinitionId: categoryId, masjidId },
    select: { id: true },
  });

  if (events.length === 0) {
    throw new Error("No events exist for this category. Generate events first.");
  }

  // Verify all members belong to this masjid and are active
  const members = await prisma.member.findMany({
    where: { id: { in: memberIds }, masjidId, status: "ACTIVE" },
    select: { id: true },
  });
  if (members.length !== memberIds.length) {
    throw new Error("Some members not found or inactive in this masjid");
  }

  let totalAssigned = 0;

  await prisma.$transaction(async (tx) => {
    for (const event of events) {
      // Delete existing assignments for these members in this event
      await tx.collectionEventAssignment.deleteMany({
        where: { eventId: event.id, memberId: { in: memberIds } },
      });

      // Create new assignments
      await tx.collectionEventAssignment.createMany({
        data: memberIds.map(memberId => ({
          eventId: event.id,
          memberId,
          expectedAmountPaise,
          status: "PENDING",
          masjidId,
        })),
        skipDuplicates: true,
      });

      totalAssigned += memberIds.length;

      // Recompute event status
      const { recomputeEventStatus } = await import("@/lib/dues");
      await recomputeEventStatus(tx, event.id);
    }

    await writeAudit(tx, {
      masjidId,
      actorUserId: "system", // Will be overwritten by caller
      action: "collectionDefinition.assignMembers",
      entityType: "CollectionEventAssignment",
      entityId: categoryId,
      after: {
        categoryId,
        memberCount: memberIds.length,
        expectedAmountPaise,
        eventCount: events.length,
      },
    });
  });

  return totalAssigned;
}