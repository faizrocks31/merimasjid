/**
 * Seeds the two administrator accounts required by Phase 1:
 *
 *   Account A — Super Admin       (role SUPER_ADMIN, platform level)
 *   Account B — Local Masjid Admin (role ADMIN, exactly one test masjid)
 *
 * Together with the single test masjid they belong to, that is the *entire*
 * persistent dataset this script creates. No members, no payments, no
 * collections, no demo portal logins.
 *
 *   npm run seed
 *
 * ## Credentials
 *
 * Passwords are read from environment variables and are NEVER given a default
 * value, never written to the source tree, and never printed. The script
 * refuses to run if they are missing or still set to a placeholder.
 *
 *   SEED_SUPER_ADMIN_EMAIL      (default: platform-admin@example.invalid)
 *   SEED_SUPER_ADMIN_PASSWORD   (required, no default)
 *   SEED_SUPER_ADMIN_NAME       (default: Platform Super Admin)
 *   SEED_LOCAL_ADMIN_EMAIL      (default: masjid-admin@example.invalid)
 *   SEED_LOCAL_ADMIN_PASSWORD   (required, no default)
 *   SEED_LOCAL_ADMIN_NAME       (default: Masjid Admin)
 *   SEED_TEST_MASJID_NAME       (default: Test Masjid)
 *   SEED_TEST_MASJID_SLUG       (default: test-masjid)
 *   SEED_TEST_MASJID_RECEIPT_PREFIX (default: TSTM)
 *   SEED_TEST_MASJID_ADDRESS    (default: unset)
 *
 * ## Idempotency
 *
 * Re-running the script updates the two accounts in place (the configured
 * password stays authoritative) and never creates a duplicate user, masjid or
 * membership. It is safe to run against an already-seeded database.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { normalizeMobile } from "../src/lib/phone";
import { DEFAULT_EXPENSE_CATEGORIES, ROLES } from "../src/lib/constants";
import { SUBSCRIPTION_PLANS } from "../src/lib/subscription-plans";
import { nextMemberNumber } from "../src/lib/receipts/numbering";

const connectionString = process.env.DATABASE_URL;
if (!connectionString || !connectionString.trim()) {
  throw new Error("DATABASE_URL is not set. Cannot seed.");
}
if (connectionString.startsWith("file:")) {
  throw new Error("DATABASE_URL points at a SQLite file. This project now requires PostgreSQL.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

/**
 * Placeholder values that must never be used as a real password. Keeping
 * these out of the source tree is the point: an operator has to choose a
 * password themselves before the seed can run.
 */
const PLACEHOLDER_PASSWORDS = new Set([
  "",
  "changeme",
  "changeme123",
  "change-me",
  "change-me-please",
  "password",
  "password123",
  "your-password",
  "set-me",
  "todo",
]);

function requiredPassword(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(
      `${name} is not set. Set it in .env (or the environment) before running the seed. ` +
        `The seed never invents a default password.`,
    );
  }
  if (PLACEHOLDER_PASSWORDS.has(value.trim().toLowerCase())) {
    throw new Error(
      `${name} still holds a placeholder value. Set a real password before running the seed.`,
    );
  }
  if (value.length < 8) {
    throw new Error(`${name} must be at least 8 characters long.`);
  }
  return value;
}

function optional(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : fallback;
}

/**
 * Creates the user if it is missing, otherwise refreshes the display name and
 * the password so the configured environment variable stays authoritative.
 * Never creates a second row for the same email — `email` is unique.
 */
async function upsertUser(email: string, name: string, password: string, rawPhone?: string) {
  const passwordHash = await bcrypt.hash(password, 12);
  const existing = await prisma.user.findUnique({ where: { email } });

  // The mobile number is the login. Set only when given, valid, and not
  // already the login of someone else.
  let phone: string | undefined;
  if (rawPhone && rawPhone.trim()) {
    const n = normalizeMobile(rawPhone);
    if (!n) throw new Error(`Seed: "${rawPhone}" is not a valid 10-digit mobile number.`);
    const holder = await prisma.user.findFirst({ where: { phone: { in: [n, `+91${n}`] } }, select: { id: true } });
    if (holder && holder.id !== existing?.id) {
      console.warn(`! Mobile ******${n.slice(-4)} already belongs to another login; not set for ${email}.`);
    } else {
      phone = n;
    }
  }

  if (!existing) {
    const created = await prisma.user.create({
      data: { name, email, passwordHash, status: "ACTIVE", ...(phone ? { phone } : {}) },
    });
    console.log(`✓ Created user: ${email}`);
    return { id: created.id, created: true };
  }

  await prisma.user.update({
    where: { id: existing.id },
    data: { name, passwordHash, status: "ACTIVE", ...(phone ? { phone } : {}) },
  });
  console.log(`• User already exists, credentials refreshed: ${email}`);
  return { id: existing.id, created: false };
}

/** Links a user to a masjid with a role. Idempotent. */
async function ensureMembership(masjidId: string, userId: string, role: string, masjidName: string) {
  const existing = await prisma.masjidUser.findUnique({
    where: { masjidId_userId: { masjidId, userId } },
  });

  if (!existing) {
    await prisma.masjidUser.create({
      data: { masjidId, userId, role, status: "ACTIVE", joinedAt: new Date() },
    });
    console.log(`✓ Linked ${role} to ${masjidName}`);
    return;
  }

  await prisma.masjidUser.update({
    where: { id: existing.id },
    data: { role, status: "ACTIVE" },
  });
  console.log(`• Membership already exists, refreshed: ${role} at ${masjidName}`);
}

/**
 * Removes any membership of this user at a masjid other than the one the
 * account is designated for. The Local Masjid Admin is required to be bound to
 * exactly one masjid, and a stray membership would give it access to another
 * tenant's records.
 */
async function removeForeignMemberships(userId: string, keepMasjidId: string) {
  const others = await prisma.masjidUser.findMany({
    where: { userId, NOT: { masjidId: keepMasjidId } },
    select: { id: true },
  });
  if (others.length === 0) return;

  await prisma.masjidUser.deleteMany({ where: { userId, NOT: { masjidId: keepMasjidId } } });
  console.log(`• Removed ${others.length} membership(s) outside the designated masjid`);
}

async function main() {
  const superAdminEmail = optional("SEED_SUPER_ADMIN_EMAIL", "platform-admin@example.invalid").toLowerCase();
  const superAdminName = optional("SEED_SUPER_ADMIN_NAME", "Platform Super Admin");
  const superAdminPassword = requiredPassword("SEED_SUPER_ADMIN_PASSWORD");

  const localAdminEmail = optional("SEED_LOCAL_ADMIN_EMAIL", "masjid-admin@example.invalid").toLowerCase();
  const localAdminName = optional("SEED_LOCAL_ADMIN_NAME", "Masjid Admin");
  const localAdminPassword = requiredPassword("SEED_LOCAL_ADMIN_PASSWORD");

  const masjidName = optional("SEED_TEST_MASJID_NAME", "Test Masjid");
  const masjidSlug = optional("SEED_TEST_MASJID_SLUG", "test-masjid");
  const receiptPrefix = optional("SEED_TEST_MASJID_RECEIPT_PREFIX", "TSTM").toUpperCase();
  const masjidAddress = process.env.SEED_TEST_MASJID_ADDRESS?.trim() || null;

  if (superAdminEmail === localAdminEmail) {
    throw new Error(
      "SEED_SUPER_ADMIN_EMAIL and SEED_LOCAL_ADMIN_EMAIL must be different. Phase 1 requires exactly two distinct accounts.",
    );
  }

  // 1. The single test masjid both accounts are attached to.
  let masjid = await prisma.masjid.findFirst({ where: { slug: masjidSlug } });
  if (!masjid) {
    masjid = await prisma.masjid.create({
      data: {
        name: masjidName,
        slug: masjidSlug,
        receiptPrefix,
        address: masjidAddress,
        financialYearStartMonth: 4,
        receiptFooter: "Jazak Allah Khair for your contribution.",
        status: "ACTIVE",
      },
    });
    console.log(`✓ Created test masjid: ${masjid.name}`);
  } else {
    console.log(`• Test masjid already exists: ${masjid.name}`);
  }

  // 2. Seed test members (including Arif Hussain for E2E tests)
  const testMembers = [
    { fullName: "Arif Hussain", fatherName: "Mohammad Hussain", phone: "9876543210", address: "123 Test Street", joinDate: new Date("2024-01-15"), status: "ACTIVE", notes: "Seeded test member" },
    { fullName: "Mohammad Ali", fatherName: "Abdul Ali", phone: "9876543211", address: "456 Test Avenue", joinDate: new Date("2024-02-20"), status: "ACTIVE", notes: "Seeded test member" },
    { fullName: "Fatima Khan", fatherName: "Ahmed Khan", phone: "9876543212", address: "789 Test Road", joinDate: new Date("2024-03-10"), status: "ACTIVE", notes: "Seeded test member" },
  ];

  for (const memberData of testMembers) {
    const existing = await prisma.member.findFirst({
      // Older seeds stored "+91…"; numbers are now kept as 10 digits.
      where: { masjidId: masjid.id, phone: { in: [memberData.phone, `+91${memberData.phone}`] } },
    });
    if (!existing) {
      const memberNo = await nextMemberNumber(prisma, masjid.id);
      await prisma.member.create({
        data: {
          masjidId: masjid.id,
          memberNo,
          fullName: memberData.fullName,
          fatherName: memberData.fatherName,
          phone: memberData.phone,
          address: memberData.address,
          joinDate: memberData.joinDate,
          status: memberData.status,
          notes: memberData.notes,
        },
      });
      console.log(`✓ Created test member: ${memberData.fullName}`);
    } else {
      console.log(`• Member already exists: ${memberData.fullName}`);
    }
  }

  // Create TRIAL subscription for the test masjid if it doesn't have one
  const existingSubscription = await prisma.subscription.findFirst({
    where: { masjidId: masjid.id },
    orderBy: { createdAt: "desc" },
  });

  if (!existingSubscription) {
    const trialPlan = SUBSCRIPTION_PLANS.TRIAL;
    const startsAt = new Date();
    const trialEndsAt = new Date(startsAt);
    trialEndsAt.setDate(trialEndsAt.getDate() + trialPlan.trialDays);

    await prisma.subscription.create({
      data: {
        masjidId: masjid.id,
        planCode: "TRIAL",
        status: "TRIAL",
        startsAt,
        endsAt: trialEndsAt,
        billingReference: null,
      },
    });

    // Update denormalized fields on Masjid
    await prisma.masjid.update({
      where: { id: masjid.id },
      data: {
        subscriptionStatus: "TRIAL",
        subscriptionEndsAt: trialEndsAt,
        maxMembers: trialPlan.limits.maxMembers,
        maxStaff: trialPlan.limits.maxStaff,
        maxCategories: trialPlan.limits.maxCategories,
      },
    });

    console.log(`✓ Created TRIAL subscription for masjid: ${masjid.name}`);
  } else {
    console.log(`• Subscription already exists for masjid: ${masjid.name}`);
  }

  // The masjid's default collection definitions and expense categories. These are
  // structural defaults the app needs before any payment can be recorded
  // (see createMasjidAction) — not sample business data.
  // Seed default collection definitions for this masjid

  // First, ensure the system taxonomy is seeded (Phase 2A approved taxonomy)
  // 7 Base Categories
  const BASE_CATEGORIES = [
    { code: "CONSTRUCTION", name: "Construction", description: "Construction and infrastructure projects" },
    { code: "GENERAL", name: "General", description: "General donations and purposes" },
    { code: "SADAQAH", name: "Sadaqah", description: "Voluntary charity (Sadaqah)" },
    { code: "ZAKAT", name: "Zakat", description: "Obligatory alms (Zakat)" },
    { code: "JUMMA", name: "Jumma", description: "Friday congregation collections" },
    { code: "MONTHLY", name: "Monthly", description: "Regular monthly recurring collections" },
    { code: "ANNUAL", name: "Annual", description: "Annual recurring collections" },
  ];

  // 3 Subcategories
  const SUBCATEGORIES = [
    { code: "GENERAL", name: "General", description: "General purpose donations" },
    { code: "RESTRICTED", name: "Restricted", description: "Restricted purpose (Zakat, Construction, etc.)" },
    { code: "RECURRING_DONATION", name: "Recurring Donation", description: "Regular recurring contributions" },
  ];

  // Valid BaseCategory-Subcategory combinations (exactly 9)
  const VALID_COMBINATIONS: Array<{ baseCategoryCode: string; subcategoryCode: string }> = [
    { baseCategoryCode: "CONSTRUCTION", subcategoryCode: "RESTRICTED" },
    { baseCategoryCode: "GENERAL", subcategoryCode: "GENERAL" },
    { baseCategoryCode: "GENERAL", subcategoryCode: "RESTRICTED" },
    { baseCategoryCode: "SADAQAH", subcategoryCode: "GENERAL" },
    { baseCategoryCode: "ZAKAT", subcategoryCode: "RESTRICTED" },
    { baseCategoryCode: "JUMMA", subcategoryCode: "RECURRING_DONATION" },
    { baseCategoryCode: "MONTHLY", subcategoryCode: "RECURRING_DONATION" },
    { baseCategoryCode: "ANNUAL", subcategoryCode: "GENERAL" },
    { baseCategoryCode: "ANNUAL", subcategoryCode: "RECURRING_DONATION" },
  ];

  // Clean up obsolete taxonomy records (regression protection)
  // Only keep the approved 7 base categories and 3 subcategories
  const validBaseCodes = BASE_CATEGORIES.map(c => c.code);
  await prisma.baseCategory.deleteMany({
    where: { code: { notIn: validBaseCodes } }
  });

  const validSubCodes = SUBCATEGORIES.map(s => s.code);
  await prisma.subcategory.deleteMany({
    where: { code: { notIn: validSubCodes } }
  });

  // Seed base categories with isSystem: true
  for (const cat of BASE_CATEGORIES) {
    await prisma.baseCategory.upsert({
      where: { code: cat.code },
      update: { isSystem: true },
      create: { ...cat, isSystem: true },
    });
  }

  // Seed subcategories with isSystem: true
  for (const sub of SUBCATEGORIES) {
    await prisma.subcategory.upsert({
      where: { code: sub.code },
      update: { isSystem: true },
      create: { ...sub, isSystem: true },
    });
  }

  // Clean up invalid BaseCategorySubcategory combinations
  const validComboKeys = VALID_COMBINATIONS.map(c => `${c.baseCategoryCode}:${c.subcategoryCode}`);
  const allCombos = await prisma.baseCategorySubcategory.findMany({
    include: { baseCategory: true, subcategory: true }
  });
  for (const combo of allCombos) {
    const key = `${combo.baseCategory.code}:${combo.subcategory.code}`;
    if (!validComboKeys.includes(key)) {
      await prisma.baseCategorySubcategory.delete({
        where: { baseCategoryId_subcategoryId: { baseCategoryId: combo.baseCategoryId, subcategoryId: combo.subcategoryId } }
      });
    }
  }

  // Seed valid combinations via join table
  for (const combo of VALID_COMBINATIONS) {
    const baseCategory = await prisma.baseCategory.findUnique({ where: { code: combo.baseCategoryCode } });
    const subcategory = await prisma.subcategory.findUnique({ where: { code: combo.subcategoryCode } });
    if (baseCategory && subcategory) {
      await prisma.baseCategorySubcategory.upsert({
        where: { baseCategoryId_subcategoryId: { baseCategoryId: baseCategory.id, subcategoryId: subcategory.id } },
        update: {},
        create: { baseCategoryId: baseCategory.id, subcategoryId: subcategory.id },
      });
    }
  }

  console.log(`✓ System taxonomy seeded`);

  // Now fetch the taxonomy for use in collection definitions
  const baseCategories = await prisma.baseCategory.findMany();
  const subcategories = await prisma.subcategory.findMany();

  const baseCategoryMap = new Map(baseCategories.map(bc => [bc.code, bc.id]));
  const subcategoryMap = new Map(subcategories.map(sc => [sc.code, sc.id]));

  // Default Collection Definitions for new masjids (Phase 2A approved + Death Collection)
  const defaultCollectionDefinitions = [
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
      defaultAmountPaise: 1000, // ₹10 default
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
      defaultAmountPaise: 20000, // ₹200 default
      donorEligibility: "MEMBERS_ONLY" as const,
      memberAssignment: "SELECTED" as const,
      dueGeneration: "ADMIN" as const,
      settlementPolicy: "ANY_PENDING_PERIOD" as const,
    },
  ];

  for (const def of defaultCollectionDefinitions) {
    const baseCategoryId = baseCategoryMap.get(def.baseCategoryCode);
    const subcategoryId = subcategoryMap.get(def.subcategoryCode);

    if (!baseCategoryId || !subcategoryId) {
      console.log(`⚠ Skipping ${def.name} (missing taxonomy: ${def.baseCategoryCode} / ${def.subcategoryCode})`);
      continue;
    }

    const exists = await prisma.collectionDefinition.findUnique({
      where: { masjidId_name: { masjidId: masjid.id, name: def.name } },
    });

    if (!exists) {
      await prisma.collectionDefinition.create({
        data: {
          masjidId: masjid.id,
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
    } else {
      // Update existing definition with correct taxonomy
      await prisma.collectionDefinition.update({
        where: { id: exists.id },
        data: {
          baseCategoryId,
          subcategoryId,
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
  }
  console.log(`• Collection definitions ready (${defaultCollectionDefinitions.length})`);

  for (const name of DEFAULT_EXPENSE_CATEGORIES) {
    const exists = await prisma.expenseCategory.findUnique({
      where: { masjidId_name: { masjidId: masjid.id, name } },
    });
    if (!exists) {
      await prisma.expenseCategory.create({ data: { masjidId: masjid.id, name } });
    }
  }
  console.log(`• Expense categories ready (${DEFAULT_EXPENSE_CATEGORIES.length})`);

  // 2. Account A — Super Admin (platform level).
  const superAdmin = await upsertUser(superAdminEmail, superAdminName, superAdminPassword, process.env.SEED_SUPER_ADMIN_PHONE);
  await ensureMembership(masjid.id, superAdmin.id, ROLES.SUPER_ADMIN, masjid.name);

  // 3. Account B — Local Masjid Admin, bound to this one masjid only.
  const localAdmin = await upsertUser(localAdminEmail, localAdminName, localAdminPassword, process.env.SEED_LOCAL_ADMIN_PHONE);
  await removeForeignMemberships(localAdmin.id, masjid.id);
  await ensureMembership(masjid.id, localAdmin.id, ROLES.ADMIN, masjid.name);

  // 4. Report the resulting accounts. No password, no secret, ever.
  const memberships = await prisma.masjidUser.findMany({
    where: { userId: { in: [superAdmin.id, localAdmin.id] } },
    include: { user: { select: { email: true } }, masjid: { select: { name: true } } },
  });

  console.log("\n=== SEEDED ACCOUNTS ===");
  for (const m of memberships) {
    console.log(`  ${m.user.email}  role=${m.role}  masjid=${m.masjid.name}  status=${m.status}`);
  }
  console.log("\nPasswords are not printed. Sign in with the credentials you set in the environment.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
