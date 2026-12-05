"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
// Every action here changes data, so a frozen (read-only) masjid is refused.
import { requireWritableStaff as requireStaff, FROZEN_ERROR } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { expenseSchema } from "@/lib/validation";
import { parseISODate } from "@/lib/dates";
import { nextExpenseNumber } from "@/lib/receipts/numbering";
import { writeAudit } from "@/modules/audit/write";
import { getDictionary } from "@/i18n";

export type ExpenseState = { error?: string; ok?: boolean } | undefined;

export async function createExpenseAction(_prev: ExpenseState, formData: FormData): Promise<ExpenseState> {
  let user;
  try {
    user = await requireStaff();
    assertCan(user.role, "expense:create");
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHENTICATED" || err.message === "FORBIDDEN" || err.message === FROZEN_ERROR)) {
      return { error: err.message };
    }
    throw err;
  }

  const parsed = expenseSchema.safeParse({
    categoryId: String(formData.get("categoryId") ?? ""),
    date: String(formData.get("date") ?? ""),
    payee: String(formData.get("payee") ?? ""),
    amountPaise: Number(formData.get("amountPaise") ?? 0),
    mode: String(formData.get("mode") ?? "CASH"),
    referenceNo: String(formData.get("referenceNo") ?? ""),
    description: String(formData.get("description") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid expense" };

  const input = parsed.data;
  const date = parseISODate(input.date);
  if (!date) return { error: "Invalid date." };

  const category = await prisma.expenseCategory.findFirst({
    where: { id: input.categoryId, masjidId: user.masjidId! },
  });
  if (!category) return { error: "Expense category not found in this Masjid." };

  const masjid = await prisma.masjid.findUnique({
    where: { id: user.masjidId! },
    select: { financialYearStartMonth: true },
  });

  try {
    await prisma.$transaction(async (tx) => {
      // Idempotency: a repeated submission returns the original record.
      const existing = await tx.expense.findFirst({
        where: { masjidId: user.masjidId!, idempotencyKey: input.idempotencyKey },
        select: { id: true, expenseNo: true },
      });
      if (existing) {
        return { ok: true };
      }

      const expenseNo = await nextExpenseNumber(tx, user.masjidId!, date, masjid?.financialYearStartMonth ?? 4);
      const created = await tx.expense.create({
        data: {
          masjidId: user.masjidId!,
          expenseNo,
          categoryId: category.id,
          date,
          payee: input.payee,
          amountPaise: input.amountPaise,
          mode: input.mode,
          referenceNo: input.referenceNo ?? null,
          description: input.description ?? null,
          enteredBy: user.id,
          approvalStatus: "PENDING",
          idempotencyKey: input.idempotencyKey,
        },
      });

      await writeAudit(tx, {
        masjidId: user.masjidId,
        actorUserId: user.id,
        action: "expense.create",
        entityType: "Expense",
        entityId: created.id,
        after: { expenseNo, amountPaise: input.amountPaise, payee: input.payee },
      });
    });

    revalidatePath("/expenses");
    revalidatePath("/dashboard");
    revalidatePath("/transactions");
    revalidatePath("/reports");
    return { ok: true };
  } catch (err) {
    console.error("createExpenseAction failed", err);
    return { error: "Could not save the expense." };
  }
}


export async function approveExpenseAction(_prev: ExpenseState, formData: FormData): Promise<ExpenseState> {
  let user;
  try {
    user = await requireStaff();
    assertCan(user.role, "expense:approve");
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHENTICATED" || err.message === "FORBIDDEN" || err.message === FROZEN_ERROR)) {
      return { error: err.message };
    }
    throw err;
  }

  const { t } = await getDictionary();
  const expenseId = String(formData.get("expenseId") ?? "");
  // No silent default: an unclear request must never turn into an approval.
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "APPROVED" && decision !== "REJECTED") return { error: t("expenseDecisionUnclear") };

  const expense = await prisma.expense.findFirst({
    where: { id: expenseId, masjidId: user.masjidId! },
  });
  if (!expense) return { error: t("expenseNotFound") };

  if (expense.approvalStatus !== "PENDING") {
    return { error: t("expenseAlreadyReviewed") };
  }

  // Separation of duties: an approver cannot review their own expense while
  // another active approver (ADMIN) exists in this Masjid. When this user is
  // the only approver, or the masjid allows self-review in its settings,
  // self-review is allowed (and audited) so expenses are not stuck forever.
  let selfReviewed = false;
  if (expense.enteredBy === user.id) {
    const [otherApprovers, masjid] = await Promise.all([
      prisma.masjidUser.count({
        where: { masjidId: user.masjidId!, role: "ADMIN", status: "ACTIVE", userId: { not: user.id } },
      }),
      prisma.masjid.findUnique({ where: { id: user.masjidId! }, select: { allowSelfExpenseApproval: true } }),
    ]);
    if (otherApprovers > 0 && !masjid?.allowSelfExpenseApproval) {
      return { error: t("expenseOwnReviewBlocked") };
    }
    selfReviewed = true;
  }

  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.expense.updateMany({
        where: { id: expense.id, masjidId: user.masjidId!, approvalStatus: "PENDING" },
        data: { approvalStatus: decision },
      });
      if (updated.count !== 1) throw new Error("EXPENSE_ALREADY_REVIEWED");

      await writeAudit(tx, {
        masjidId: user.masjidId,
        actorUserId: user.id,
        action: "expense.decide",
        entityType: "Expense",
        entityId: expense.id,
        before: { approvalStatus: expense.approvalStatus },
        after: { approvalStatus: decision, selfReviewed },
      });
    });

    revalidatePath("/expenses");
    revalidatePath("/dashboard");
    revalidatePath("/transactions");
    revalidatePath("/reports");
    return { ok: true };
  } catch (err) {
    console.error("approveExpenseAction failed", err);
    if (err instanceof Error && err.message === "EXPENSE_ALREADY_REVIEWED") return { error: t("expenseAlreadyReviewed") };
    return { error: t("expenseDecisionFailed") };
  }
}

/** Masjid setting: may an admin review an expense they entered themselves? */
export async function setSelfExpenseApprovalAction(_prev: ExpenseState, formData: FormData): Promise<ExpenseState> {
  let user;
  try {
    user = await requireStaff();
    assertCan(user.role, "settings:write");
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHENTICATED" || err.message === "FORBIDDEN" || err.message === FROZEN_ERROR)) {
      return { error: err.message };
    }
    throw err;
  }
  const allow = formData.get("allow") === "1";
  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.masjid.findUnique({ where: { id: user.masjidId! }, select: { allowSelfExpenseApproval: true } });
      await tx.masjid.update({ where: { id: user.masjidId! }, data: { allowSelfExpenseApproval: allow } });
      await writeAudit(tx, {
        masjidId: user.masjidId,
        actorUserId: user.id,
        action: "settings.selfExpenseApproval",
        entityType: "Masjid",
        entityId: user.masjidId!,
        before: { allowSelfExpenseApproval: before?.allowSelfExpenseApproval ?? false },
        after: { allowSelfExpenseApproval: allow },
      });
    });
    revalidatePath("/expenses");
    return { ok: true };
  } catch (err) {
    console.error("setSelfExpenseApprovalAction failed", err);
    const { t } = await getDictionary();
    return { error: t("errorGeneric") };
  }
}
