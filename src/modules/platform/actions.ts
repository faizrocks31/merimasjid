"use server";
import { normalizeMobile } from "@/lib/phone";
import { findUserByMobile } from "@/lib/member-numbers";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { seedMasjidDefaults } from "./defaults";
import { writeAudit } from "@/modules/audit/write";
import { assertCan } from "@/lib/permissions";
import { SUBSCRIPTION_PLANS, type SubscriptionPlanCode } from "@/lib/subscription-plans";
import { getSubscription, createSubscriptionForMasjid, updateSubscription, cancelSubscription, reactivateSubscription, changePlan } from "@/lib/subscription";
import { hashPassword } from "@/lib/auth";
import type { PlatformKey } from "@/i18n/platform";
import { cookies } from "next/headers";
import { isLocale } from "@/i18n/config";
import { fill, passwordText } from "@/i18n/password";
import { resetToMobilePassword } from "@/lib/password-reset";

/**
 * `error` is an English message (kept for logs and tests); `code` names the
 * platform dictionary entry the screen shows instead, in the admin's language.
 */
export type MasjidActionState = { ok?: boolean; error?: string; code?: PlatformKey; message?: string } | undefined;

/** The platform owner: a SUPER_ADMIN membership on any masjid. */
async function requirePlatformAdmin() {
  const user = await requireUser();
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) {
    throw new Error("FORBIDDEN");
  }
  return user;
}

const DEFAULT_RECEIPT_FOOTER = "Jazak Allah Khair for your contribution.";

/** A 10-digit Indian mobile, with an optional +91 / 0 in front and any spaces or dashes. */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Changes a masjid's status:
 *  - suspend / activate: the masjid's staff are locked out, or let back in.
 *  - freeze / unfreeze: the masjid becomes read-only (people can sign in, look
 *    at their data and print receipts, but nothing can be added or edited), or
 *    goes back to normal.
 * Nothing is ever deleted. Called directly from the client (not through a form
 * action), so it returns a state object rather than void.
 */
const STATUS_CHANGES = {
  suspend: { from: ["ACTIVE", "FROZEN"], to: "SUSPENDED", audit: "masjid.suspend" },
  activate: { from: ["SUSPENDED"], to: "ACTIVE", audit: "masjid.activate" },
  freeze: { from: ["ACTIVE", "SUSPENDED"], to: "FROZEN", audit: "masjid.freeze" },
  unfreeze: { from: ["FROZEN"], to: "ACTIVE", audit: "masjid.unfreeze" },
} as const;

export async function setMasjidStatusAction(formData: FormData): Promise<MasjidActionState> {
  const user = await requirePlatformAdmin();

  const masjidId = String(formData.get("masjidId") ?? "");
  const action = String(formData.get("action") ?? "");

  if (!masjidId || !Object.hasOwn(STATUS_CHANGES, action)) {
    return { error: "Invalid request.", code: "errGeneric" };
  }
  const change = STATUS_CHANGES[action as keyof typeof STATUS_CHANGES];

  try {
    const masjid = await prisma.masjid.findUnique({
      where: { id: masjidId },
      select: { status: true, name: true, deletedAt: true },
    });
    if (!masjid) return { error: "Masjid not found.", code: "errNotFound" };
    // A masjid that an older version marked deleted stays that way: changing
    // its status would show it as active while every sign-in is still refused.
    if (masjid.deletedAt) return { error: "This masjid is deleted.", code: "errDeletedMasjid" };

    if (masjid.status === change.to) return { ok: true };
    if (!(change.from as readonly string[]).includes(masjid.status)) {
      return { error: "This change is not possible from the current status.", code: "errGeneric" };
    }

    await prisma.$transaction(async (tx) => {
      await tx.masjid.update({ where: { id: masjidId }, data: { status: change.to } });
      await writeAudit(tx, {
        masjidId,
        actorUserId: user.id,
        action: change.audit,
        entityType: "Masjid",
        entityId: masjidId,
        before: { status: masjid.status },
        after: { status: change.to },
      });
    });

    revalidatePath("/platform");
    revalidatePath(`/platform/masjids/${masjidId}`);
    return { ok: true };
  } catch (err) {
    console.error("setMasjidStatusAction failed", err);
    return { error: "Could not update masjid status.", code: "errGeneric" };
  }
}

/**
 * The platform admin puts a masjid admin's password back to the admin's mobile
 * number. The admin must create a new password at the next sign-in (within 30
 * days), and any lock is cleared. Messages are Hindi or English only.
 */
export async function resetMasjidAdminPasswordAction(formData: FormData): Promise<MasjidActionState> {
  const user = await requirePlatformAdmin();
  const store = await cookies();
  const value = store.get("masjid_locale")?.value;
  const p = passwordText(value === "en" && isLocale(value) ? "en" : "hi");

  const masjidId = String(formData.get("masjidId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  if (!masjidId || !userId || userId === user.id) return { error: p.errNotAllowed };

  const membership = await prisma.masjidUser.findFirst({
    where: { masjidId, userId, role: ROLES.ADMIN, status: "ACTIVE" },
    select: { user: { select: { id: true, name: true, phone: true } } },
  });
  if (!membership) return { error: p.errNotAllowed };

  const phone = normalizeMobile(membership.user.phone);
  if (!phone) return { error: p.errNoPhone };

  try {
    await prisma.$transaction(async (tx) => {
      await resetToMobilePassword(tx, membership.user.id, phone);
      await writeAudit(tx, {
        masjidId,
        actorUserId: user.id,
        action: "admin.password_reset",
        entityType: "User",
        entityId: membership.user.id,
        metadata: { adminName: membership.user.name },
      });
    });
  } catch (err) {
    console.error("resetMasjidAdminPasswordAction failed", err);
    return { error: p.errGeneric };
  }

  revalidatePath(`/platform/masjids/${masjidId}`);
  return { ok: true, message: fill(p.resetDone, { name: membership.user.name }) };
}

/**
 * One-step create, kept for scripts and tests. The screens use the two-step
 * flow below, which also creates the plan and the first admin.
 */
export async function createMasjidAction(
  _prev: MasjidActionState,
  formData: FormData,
): Promise<MasjidActionState> {
  const user = await requirePlatformAdmin();

  const name = String(formData.get("name") ?? "").trim();
  const slug = slugify(String(formData.get("slug") || name));
  const receiptPrefix = String(formData.get("receiptPrefix") ?? "").trim().toUpperCase();
  const address = String(formData.get("address") ?? "").trim() || null;
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const email = String(formData.get("email") ?? "").trim().toLowerCase() || null;
  const financialYearStartMonth = Number(formData.get("financialYearStartMonth") ?? 4);
  const receiptFooter = String(formData.get("receiptFooter") ?? "").trim() || DEFAULT_RECEIPT_FOOTER;

  const invalid = validateMasjidFields({ name, slug, receiptPrefix, financialYearStartMonth });
  if (invalid) return { error: invalid.message, code: invalid.code };

  const duplicate = await findDuplicate(slug, receiptPrefix, null);
  if (duplicate) return { error: duplicate.message, code: duplicate.code };

  try {
    await prisma.$transaction(async (tx) => {
      const masjid = await tx.masjid.create({
        data: { name, slug, receiptPrefix, address, phone, email, financialYearStartMonth, receiptFooter, status: "ACTIVE" },
      });
      await seedMasjidDefaults(tx, masjid.id);
      await writeAudit(tx, {
        masjidId: masjid.id,
        actorUserId: user.id,
        action: "masjid.create",
        entityType: "Masjid",
        entityId: masjid.id,
        after: { name, slug, receiptPrefix, financialYearStartMonth },
      });
    });
    revalidatePath("/platform");
  } catch (err) {
    console.error("createMasjidAction failed", err);
    return { error: "Could not create masjid.", code: "errGeneric" };
  }

  redirect("/platform");
}

// ============================================
// TWO-STEP MASJID REGISTRATION (SUPER_ADMIN only)
// ============================================

/** Field errors hold dictionary keys, so the form shows them in the admin's language. */
export type MasjidStep1State =
  | { ok?: boolean; error?: string; code?: PlatformKey; fieldErrors?: Record<string, PlatformKey>; masjidId?: string }
  | undefined;
export type MasjidStep2State =
  | { ok?: boolean; error?: string; code?: PlatformKey; fieldErrors?: Record<string, PlatformKey> }
  | undefined;

/**
 * Step 1: creates the masjid with its plan and default categories, and returns
 * its id so the screen can move straight on to step 2 (the admin account).
 * The masjid's own mobile and email are contact details, not logins, so they
 * are not checked against existing user accounts.
 */
export async function createMasjidStep1Action(
  _prev: MasjidStep1State,
  formData: FormData,
): Promise<MasjidStep1State> {
  const user = await requirePlatformAdmin();

  const name = String(formData.get("name") ?? "").trim();
  const slug = slugify(String(formData.get("slug") || name));
  const receiptPrefix = String(formData.get("receiptPrefix") ?? "").trim().toUpperCase();
  const address = String(formData.get("address") ?? "").trim() || null;
  const rawPhone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase() || null;
  const financialYearStartMonth = Number(formData.get("financialYearStartMonth") || 4);
  const receiptFooter = String(formData.get("receiptFooter") ?? "").trim() || DEFAULT_RECEIPT_FOOTER;
  const planCode = String(formData.get("planCode") || "TRIAL") as SubscriptionPlanCode;

  const fieldErrors: Record<string, PlatformKey> = {};
  if (!name) fieldErrors.name = "errRequired";
  if (!slug) fieldErrors.slug = "errRequired";
  if (!/^[A-Z0-9]{2,8}$/.test(receiptPrefix)) fieldErrors.receiptPrefix = "errPrefix";
  if (!Number.isInteger(financialYearStartMonth) || financialYearStartMonth < 1 || financialYearStartMonth > 12) {
    fieldErrors.financialYearStartMonth = "errGeneric";
  }
  const phone = normalizeMobile(rawPhone);
  if (!rawPhone) fieldErrors.phone = "errRequired";
  else if (!phone) fieldErrors.phone = "errPhone";
  if (email && !EMAIL_RE.test(email)) fieldErrors.email = "errEmail";
  if (!Object.keys(SUBSCRIPTION_PLANS).includes(planCode)) fieldErrors.planCode = "errGeneric";
  if (Object.keys(fieldErrors).length > 0) {
    return { error: "Please correct the highlighted fields.", code: "errFixFields", fieldErrors };
  }

  const duplicate = await findDuplicate(slug, receiptPrefix, null);
  if (duplicate) {
    return { error: duplicate.message, code: duplicate.code, fieldErrors: { [duplicate.field]: duplicate.code } };
  }

  try {
    const masjid = await prisma.$transaction(async (tx) => {
      const created = await tx.masjid.create({
        data: { name, slug, receiptPrefix, address, phone, email, financialYearStartMonth, receiptFooter, status: "ACTIVE" },
      });
      await seedMasjidDefaults(tx, created.id);
      await createSubscriptionForMasjid(tx, created.id, planCode);
      await writeAudit(tx, {
        masjidId: created.id,
        actorUserId: user.id,
        action: "masjid.create",
        entityType: "Masjid",
        entityId: created.id,
        after: { name, slug, receiptPrefix, financialYearStartMonth, planCode },
      });
      return created;
    });

    revalidatePath("/platform");
    return { ok: true, masjidId: masjid.id };
  } catch (err) {
    console.error("createMasjidStep1Action failed", err);
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      const target = String((err as { meta?: { target?: string[] } }).meta?.target?.[0] ?? "");
      if (target === "slug") return { error: "A masjid with this slug already exists.", code: "errSlugTaken", fieldErrors: { slug: "errSlugTaken" } };
      if (target === "receiptPrefix") return { error: "A masjid with this receipt prefix already exists.", code: "errPrefixTaken", fieldErrors: { receiptPrefix: "errPrefixTaken" } };
    }
    return { error: "Could not create masjid.", code: "errGeneric" };
  }
}

/**
 * Step 2: creates a Masjid Admin account for a masjid. Also used later, from
 * the masjid's page, for a masjid that was left without an admin.
 */
export async function createMasjidStep2Action(
  _prev: MasjidStep2State,
  formData: FormData,
): Promise<MasjidStep2State> {
  const user = await requirePlatformAdmin();

  const masjidId = String(formData.get("masjidId") ?? "");
  const adminName = String(formData.get("adminName") ?? "").trim();
  const adminEmail = String(formData.get("adminEmail") ?? "").trim().toLowerCase();
  const rawPhone = String(formData.get("adminPhone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!masjidId) return { error: "Invalid request: masjidId missing.", code: "errGeneric" };

  const fieldErrors: Record<string, PlatformKey> = {};
  if (!adminName) fieldErrors.adminName = "errRequired";
  // The mobile number is the login; the email is optional.
  if (adminEmail && !EMAIL_RE.test(adminEmail)) fieldErrors.adminEmail = "errEmail";
  const adminPhone = normalizeMobile(rawPhone);
  if (!rawPhone) fieldErrors.adminPhone = "errRequired";
  else if (!adminPhone) fieldErrors.adminPhone = "errPhone";
  if (password.length < 8) fieldErrors.password = "errPasswordShort";
  else if (password !== confirmPassword) fieldErrors.confirmPassword = "errPasswordMismatch";
  if (Object.keys(fieldErrors).length > 0) {
    return { error: "Please correct the highlighted fields.", code: "errFixFields", fieldErrors };
  }

  const masjid = await prisma.masjid.findUnique({ where: { id: masjidId }, select: { id: true, deletedAt: true } });
  if (!masjid) return { error: "Masjid not found.", code: "errNotFound" };
  if (masjid.deletedAt) return { error: "This masjid is deleted.", code: "errDeletedMasjid" };

  // Email and mobile identify a login, so they must be unique across all users.
  const [existingEmail, existingPhone] = await Promise.all([
    adminEmail ? prisma.user.findFirst({ where: { email: { equals: adminEmail, mode: "insensitive" } }, select: { id: true } }) : null,
    findUserByMobile(prisma, adminPhone),
  ]);
  if (existingEmail) return { error: "This email is already registered.", code: "errEmailTaken", fieldErrors: { adminEmail: "errEmailTaken" } };
  if (existingPhone) return { error: "This mobile number is already registered.", code: "errPhoneTaken", fieldErrors: { adminPhone: "errPhoneTaken" } };

  try {
    await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: { name: adminName, email: adminEmail || null, phone: adminPhone, passwordHash: await hashPassword(password) },
      });
      await tx.masjidUser.create({
        data: { masjidId, userId: createdUser.id, role: "ADMIN", status: "ACTIVE", joinedAt: new Date() },
      });
      await writeAudit(tx, {
        masjidId,
        actorUserId: user.id,
        action: "masjid.admin.create",
        entityType: "MasjidUser",
        entityId: createdUser.id,
        after: { adminEmail, adminPhone, role: "ADMIN" },
      });
    });

    revalidatePath("/platform");
    revalidatePath(`/platform/masjids/${masjidId}`);
    return { ok: true };
  } catch (err) {
    console.error("createMasjidStep2Action failed", err);
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      const target = String((err as { meta?: { target?: string[] } }).meta?.target?.[0] ?? "");
      if (target === "email") return { error: "This email is already registered.", code: "errEmailTaken", fieldErrors: { adminEmail: "errEmailTaken" } };
      if (target === "phone") return { error: "This mobile number is already registered.", code: "errPhoneTaken", fieldErrors: { adminPhone: "errPhoneTaken" } };
    }
    return { error: "Could not create admin account.", code: "errGeneric" };
  }
}

/**
 * Updates a masjid's details. The status is NOT edited here: the form used to
 * carry it, and a lost field silently re-activated suspended masjids. Suspend
 * and activate have their own confirmed buttons (setMasjidStatusAction).
 */
export async function updateMasjidAction(
  _prev: MasjidActionState,
  formData: FormData,
): Promise<MasjidActionState> {
  const user = await requirePlatformAdmin();

  const masjidId = String(formData.get("masjidId") ?? "");
  if (!masjidId) return { error: "Invalid request.", code: "errGeneric" };

  const name = String(formData.get("name") ?? "").trim();
  const slug = slugify(String(formData.get("slug") || name));
  const receiptPrefix = String(formData.get("receiptPrefix") ?? "").trim().toUpperCase();
  const address = String(formData.get("address") ?? "").trim() || null;
  const rawPhone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase() || null;
  const financialYearStartMonth = Number(formData.get("financialYearStartMonth") || 4);
  const receiptFooter = String(formData.get("receiptFooter") ?? "").trim() || DEFAULT_RECEIPT_FOOTER;

  const requestedPlan = String(formData.get("planCode") ?? "").trim() as SubscriptionPlanCode | "";
  if (requestedPlan && !Object.keys(SUBSCRIPTION_PLANS).includes(requestedPlan)) {
    return { error: "Invalid plan code.", code: "errGeneric" };
  }

  const invalid = validateMasjidFields({ name, slug, receiptPrefix, financialYearStartMonth });
  if (invalid) return { error: invalid.message, code: invalid.code };
  const phone = rawPhone ? normalizeMobile(rawPhone) : null;
  if (rawPhone && !phone) return { error: "Enter a valid 10-digit mobile number.", code: "errPhone" };
  if (email && !EMAIL_RE.test(email)) return { error: "Enter a valid email address.", code: "errEmail" };

  const duplicate = await findDuplicate(slug, receiptPrefix, masjidId);
  if (duplicate) return { error: duplicate.message, code: duplicate.code };

  const existing = await prisma.masjid.findUnique({
    where: { id: masjidId },
    select: { name: true, slug: true, receiptPrefix: true, address: true, phone: true, email: true, financialYearStartMonth: true, receiptFooter: true, deletedAt: true },
  });
  if (!existing) return { error: "Masjid not found.", code: "errNotFound" };
  if (existing.deletedAt) return { error: "This masjid is deleted.", code: "errDeletedMasjid" };
  const before = {
    name: existing.name,
    slug: existing.slug,
    receiptPrefix: existing.receiptPrefix,
    address: existing.address,
    phone: existing.phone,
    email: existing.email,
    financialYearStartMonth: existing.financialYearStartMonth,
    receiptFooter: existing.receiptFooter,
  };

  // A plan is changed only when it differs from the live one; freeze/suspend
  // (Masjid.status) is a separate switch and is never touched here.
  const currentSub = await getSubscription(masjidId);
  const currentPlan = currentSub && currentSub.status !== "CANCELLED" ? currentSub.planCode : null;
  const planToApply = requestedPlan && requestedPlan !== currentPlan ? requestedPlan : null;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.masjid.update({
        where: { id: masjidId },
        data: { name, slug, receiptPrefix, address, phone, email, financialYearStartMonth, receiptFooter },
      });
      await writeAudit(tx, {
        masjidId,
        actorUserId: user.id,
        action: "masjid.update",
        entityType: "Masjid",
        entityId: masjidId,
        before,
        after: { name, slug, receiptPrefix, address, phone, email, financialYearStartMonth, receiptFooter },
      });
    });
  } catch (err) {
    console.error("updateMasjidAction failed", err);
    return { error: "Could not update masjid.", code: "errGeneric" };
  }

  // Done after the details are saved: the plan's limits are computed from the
  // committed subscription rows, so this cannot run inside the transaction.
  if (planToApply) {
    try {
      await createSubscriptionForMasjid(prisma, masjidId, planToApply);
      await writeAudit(prisma, {
        masjidId,
        actorUserId: user.id,
        action: "masjid.plan.change",
        entityType: "Subscription",
        entityId: masjidId,
        before: { planCode: currentPlan },
        after: { planCode: planToApply },
      });
    } catch (err) {
      console.error("updateMasjidAction plan change failed", err);
      return { error: "Details saved, but the plan could not be changed.", code: "errGeneric" };
    }
  }

  revalidatePath("/platform");
  revalidatePath(`/platform/masjids/${masjidId}`);
  redirect(`/platform/masjids/${masjidId}`);
}

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function validateMasjidFields(fields: {
  name: string;
  slug: string;
  receiptPrefix: string;
  financialYearStartMonth: number;
}): { message: string; code: PlatformKey } | null {
  if (!fields.name) return { message: "Name is required.", code: "errRequired" };
  if (!fields.slug) return { message: "Slug is required.", code: "errRequired" };
  if (fields.receiptPrefix.length < 2 || fields.receiptPrefix.length > 8) {
    return { message: "Receipt prefix must be 2-8 characters.", code: "errPrefix" };
  }
  if (!/^[A-Z0-9]+$/.test(fields.receiptPrefix)) {
    return { message: "Receipt prefix must be uppercase letters and digits only.", code: "errPrefix" };
  }
  if (!Number.isInteger(fields.financialYearStartMonth) || fields.financialYearStartMonth < 1 || fields.financialYearStartMonth > 12) {
    return { message: "Invalid financial year start month.", code: "errGeneric" };
  }
  return null;
}

async function findDuplicate(
  slug: string,
  receiptPrefix: string,
  excludeMasjidId: string | null,
): Promise<{ message: string; code: PlatformKey; field: "slug" | "receiptPrefix" } | null> {
  const where = excludeMasjidId ? { NOT: { id: excludeMasjidId } } : {};
  const [existingSlug, existingPrefix] = await Promise.all([
    prisma.masjid.findFirst({ where: { slug, ...where }, select: { id: true } }),
    prisma.masjid.findFirst({ where: { receiptPrefix, ...where }, select: { id: true } }),
  ]);
  if (existingSlug) return { message: "A masjid with this slug already exists.", code: "errSlugTaken", field: "slug" };
  if (existingPrefix) return { message: "A masjid with this receipt prefix already exists.", code: "errPrefixTaken", field: "receiptPrefix" };
  return null;
}

/**
 * Creates a subscription for a masjid (SUPER_ADMIN only)
 */
export async function createSubscriptionAction(
  _prev: MasjidActionState,
  formData: FormData,
): Promise<MasjidActionState> {
  const user = await requireUser();
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) {
    return { error: "FORBIDDEN" };
  }
  assertCan(user.role, "subscription:manage");

  const masjidId = String(formData.get("masjidId") ?? "");
  const planCode = String(formData.get("planCode") ?? "TRIAL") as SubscriptionPlanCode;
  const billingReference = String(formData.get("billingReference") ?? "") || null;

  if (!masjidId) return { error: "Masjid ID is required." };
  if (!Object.keys(SUBSCRIPTION_PLANS).includes(planCode)) {
    return { error: "Invalid plan code." };
  }

  try {
    const masjid = await prisma.masjid.findUnique({ where: { id: masjidId } });
    if (!masjid) return { error: "Masjid not found." };

    await createSubscriptionForMasjid(prisma, masjidId, planCode, new Date(), undefined, billingReference ?? undefined);

    revalidatePath("/platform");
    revalidatePath(`/platform/masjids/${masjidId}`);
    return { ok: true };
  } catch (err) {
    console.error("createSubscriptionAction failed", err);
    return { error: "Could not create subscription." };
  }
}

/**
 * Updates a subscription (plan change, status change, billing reference)
 */
export async function updateSubscriptionAction(
  _prev: MasjidActionState,
  formData: FormData,
): Promise<MasjidActionState> {
  const user = await requireUser();
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) {
    return { error: "FORBIDDEN" };
  }
  assertCan(user.role, "subscription:manage");

  const subscriptionId = String(formData.get("subscriptionId") ?? "");
  const planCode = String(formData.get("planCode") ?? "") as SubscriptionPlanCode | "";
  const status = String(formData.get("status") ?? "") as "ACTIVE" | "SUSPENDED" | "CANCELLED" | "";
  const endsAt = formData.get("endsAt") ? new Date(String(formData.get("endsAt"))) : undefined;
  const billingReference = String(formData.get("billingReference") ?? "") || null;

  if (!subscriptionId) return { error: "Subscription ID is required." };

  try {
    const subscription = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return { error: "Subscription not found." };

    const updateData: {
      planCode?: SubscriptionPlanCode;
      status?: "ACTIVE" | "SUSPENDED" | "CANCELLED";
      endsAt?: Date | null;
      billingReference?: string | null;
    } = {};

    if (planCode && Object.keys(SUBSCRIPTION_PLANS).includes(planCode)) {
      updateData.planCode = planCode;
    }
    if (status && ["ACTIVE", "SUSPENDED", "CANCELLED"].includes(status)) {
      updateData.status = status;
    }
    if (endsAt !== undefined) {
      updateData.endsAt = endsAt;
    }
    if (billingReference !== null || billingReference !== "") {
      updateData.billingReference = billingReference;
    }

    await updateSubscription(subscriptionId, updateData);

    revalidatePath("/platform");
    revalidatePath(`/platform/masjids/${subscription.masjidId}`);
    return { ok: true };
  } catch (err) {
    console.error("updateSubscriptionAction failed", err);
    return { error: "Could not update subscription." };
  }
}

/**
 * Cancels a subscription
 */
export async function cancelSubscriptionAction(
  _prev: MasjidActionState,
  formData: FormData,
): Promise<MasjidActionState> {
  const user = await requireUser();
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) {
    return { error: "FORBIDDEN" };
  }
  assertCan(user.role, "subscription:manage");

  const subscriptionId = String(formData.get("subscriptionId") ?? "");
  if (!subscriptionId) return { error: "Subscription ID is required." };

  try {
    const subscription = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return { error: "Subscription not found." };

    await cancelSubscription(subscriptionId);

    revalidatePath("/platform");
    revalidatePath(`/platform/masjids/${subscription.masjidId}`);
    return { ok: true };
  } catch (err) {
    console.error("cancelSubscriptionAction failed", err);
    return { error: "Could not cancel subscription." };
  }
}

/**
 * Reactivates a cancelled/suspended subscription
 */
export async function reactivateSubscriptionAction(
  _prev: MasjidActionState,
  formData: FormData,
): Promise<MasjidActionState> {
  const user = await requireUser();
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) {
    return { error: "FORBIDDEN" };
  }
  assertCan(user.role, "subscription:manage");

  const subscriptionId = String(formData.get("subscriptionId") ?? "");
  const endsAt = formData.get("endsAt") ? new Date(String(formData.get("endsAt"))) : undefined;

  if (!subscriptionId) return { error: "Subscription ID is required." };

  try {
    const subscription = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return { error: "Subscription not found." };

    await reactivateSubscription(subscriptionId, endsAt);

    revalidatePath("/platform");
    revalidatePath(`/platform/masjids/${subscription.masjidId}`);
    return { ok: true };
  } catch (err) {
    console.error("reactivateSubscriptionAction failed", err);
    return { error: "Could not reactivate subscription." };
  }
}

/**
 * Changes the plan for a subscription
 */
export async function changePlanAction(
  _prev: MasjidActionState,
  formData: FormData,
): Promise<MasjidActionState> {
  const user = await requireUser();
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) {
    return { error: "FORBIDDEN" };
  }
  assertCan(user.role, "subscription:manage");

  const subscriptionId = String(formData.get("subscriptionId") ?? "");
  const newPlanCode = String(formData.get("newPlanCode") ?? "") as SubscriptionPlanCode;
  const endsAt = formData.get("endsAt") ? new Date(String(formData.get("endsAt"))) : undefined;

  if (!subscriptionId) return { error: "Subscription ID is required." };
  if (!newPlanCode || !Object.keys(SUBSCRIPTION_PLANS).includes(newPlanCode)) {
    return { error: "Invalid plan code." };
  }

  try {
    const subscription = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) return { error: "Subscription not found." };

    await changePlan(subscriptionId, newPlanCode, endsAt);

    revalidatePath("/platform");
    revalidatePath(`/platform/masjids/${subscription.masjidId}`);
    return { ok: true };
  } catch (err) {
    console.error("changePlanAction failed", err);
    return { error: "Could not change plan." };
  }
}
