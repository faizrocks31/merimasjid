import type { Prisma } from "@prisma/client";
import { DEFAULT_EXPENSE_CATEGORIES } from "@/lib/constants";

/** The collection types every new masjid starts with. */
const DEFAULT_COLLECTION_DEFINITIONS = [
  {
    name: "Monthly Chanda",
    baseCategoryCode: "MONTHLY",
    subcategoryCode: "RECURRING_DONATION",
    description: "Regular monthly contribution from members",
    frequency: "MONTHLY" as const,
    amountType: "VARIABLE" as const,
    defaultAmountPaise: null,
    donorEligibility: "MEMBERS_ONLY" as const,
    memberAssignment: "ALL_ELIGIBLE" as const,
    dueGeneration: "AUTOMATIC" as const,
    settlementPolicy: "OLDEST_FIRST" as const,
  },
  {
    name: "Annual Chanda",
    baseCategoryCode: "ANNUAL",
    subcategoryCode: "RECURRING_DONATION",
    description: "Annual contribution from members",
    frequency: "ANNUAL" as const,
    amountType: "VARIABLE" as const,
    defaultAmountPaise: null,
    donorEligibility: "MEMBERS_ONLY" as const,
    memberAssignment: "ALL_ELIGIBLE" as const,
    dueGeneration: "AUTOMATIC" as const,
    settlementPolicy: "OLDEST_FIRST" as const,
  },
  {
    name: "General Donation",
    baseCategoryCode: "GENERAL",
    subcategoryCode: "GENERAL",
    description: "General purpose donations from members and walk-ins",
    frequency: "ONE_TIME" as const,
    amountType: "VARIABLE" as const,
    defaultAmountPaise: null,
    donorEligibility: "BOTH" as const,
    memberAssignment: "SELECTED" as const,
    dueGeneration: "ADMIN" as const,
    settlementPolicy: "ANY_PENDING_PERIOD" as const,
  },
  {
    name: "Zakat",
    baseCategoryCode: "ZAKAT",
    subcategoryCode: "RESTRICTED",
    description: "Obligatory Zakat collections (restricted purpose)",
    frequency: "ANNUAL" as const,
    amountType: "VARIABLE" as const,
    defaultAmountPaise: null,
    donorEligibility: "MEMBERS_ONLY" as const,
    memberAssignment: "SELECTED" as const,
    dueGeneration: "ADMIN" as const,
    settlementPolicy: "ANY_PENDING_PERIOD" as const,
  },
  {
    name: "Construction Fund",
    baseCategoryCode: "CONSTRUCTION",
    subcategoryCode: "RESTRICTED",
    description: "Building and infrastructure fund (restricted purpose)",
    frequency: "EVENT_BASED" as const,
    amountType: "VARIABLE" as const,
    defaultAmountPaise: null,
    donorEligibility: "BOTH" as const,
    memberAssignment: "SELECTED" as const,
    dueGeneration: "ADMIN" as const,
    settlementPolicy: "ANY_PENDING_PERIOD" as const,
  },
  {
    name: "Jumma Collection",
    baseCategoryCode: "JUMMA",
    subcategoryCode: "RECURRING_DONATION",
    description: "Friday congregation collection",
    frequency: "WEEKLY" as const,
    amountType: "FIXED" as const,
    defaultAmountPaise: 1000,
    donorEligibility: "BOTH" as const,
    memberAssignment: "SELECTED" as const,
    dueGeneration: "ADMIN" as const,
    settlementPolicy: "ANY_PENDING_PERIOD" as const,
  },
  {
    name: "Milad-un-Nabi",
    baseCategoryCode: "ANNUAL",
    subcategoryCode: "GENERAL",
    description: "Annual Milad-un-Nabi celebration collection",
    frequency: "ANNUAL" as const,
    amountType: "VARIABLE" as const,
    defaultAmountPaise: null,
    donorEligibility: "BOTH" as const,
    memberAssignment: "SELECTED" as const,
    dueGeneration: "ADMIN" as const,
    settlementPolicy: "ANY_PENDING_PERIOD" as const,
  },
  {
    name: "Shab-e-Qadr",
    baseCategoryCode: "ANNUAL",
    subcategoryCode: "GENERAL",
    description: "Shab-e-Qadr night collection",
    frequency: "EVENT_BASED" as const,
    amountType: "VARIABLE" as const,
    defaultAmountPaise: null,
    donorEligibility: "BOTH" as const,
    memberAssignment: "SELECTED" as const,
    dueGeneration: "ADMIN" as const,
    settlementPolicy: "ANY_PENDING_PERIOD" as const,
  },
  {
    name: "Death Collection",
    baseCategoryCode: "GENERAL",
    subcategoryCode: "RESTRICTED",
    description: "Death collection for deceased family support",
    frequency: "EVENT_BASED" as const,
    amountType: "FIXED" as const,
    defaultAmountPaise: 20000,
    donorEligibility: "MEMBERS_ONLY" as const,
    memberAssignment: "SELECTED" as const,
    dueGeneration: "ADMIN" as const,
    settlementPolicy: "ANY_PENDING_PERIOD" as const,
  },
] as const;

/**
 * Gives a new masjid its default collection types and expense categories, so it
 * is usable straight away. Runs inside the caller's transaction.
 */
export async function seedMasjidDefaults(tx: Prisma.TransactionClient, masjidId: string): Promise<void> {
  const [baseCategories, subcategories] = await Promise.all([
    tx.baseCategory.findMany(),
    tx.subcategory.findMany(),
  ]);
  const baseCategoryMap = new Map(baseCategories.map((bc) => [bc.code, bc.id]));
  const subcategoryMap = new Map(subcategories.map((sc) => [sc.code, sc.id]));

  for (const def of DEFAULT_COLLECTION_DEFINITIONS) {
    const baseCategoryId = baseCategoryMap.get(def.baseCategoryCode);
    const subcategoryId = subcategoryMap.get(def.subcategoryCode);
    if (!baseCategoryId || !subcategoryId) {
      console.warn(`Skipping default collection "${def.name}": missing taxonomy ${def.baseCategoryCode} / ${def.subcategoryCode}`);
      continue;
    }
    await tx.collectionDefinition.create({
      data: {
        masjidId,
        name: def.name,
        baseCategoryId,
        subcategoryId,
        description: def.description,
        active: true,
        showInPaymentReceived: true,
        frequency: def.frequency,
        amountType: def.amountType,
        defaultAmountPaise: def.defaultAmountPaise,
        donorEligibility: def.donorEligibility,
        memberAssignment: def.memberAssignment,
        dueGeneration: def.dueGeneration,
        settlementPolicy: def.settlementPolicy,
      },
    });
  }

  for (const name of DEFAULT_EXPENSE_CATEGORIES) {
    await tx.expenseCategory.create({ data: { masjidId, name } });
  }
}
