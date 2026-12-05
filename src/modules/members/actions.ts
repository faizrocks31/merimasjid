"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
// Every action here changes data, so a frozen (read-only) masjid is refused.
import { requireWritableStaff as requireStaff } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { memberSchema } from "@/lib/validation";
import { parseISODate } from "@/lib/dates";
import { isRealDate } from "@/modules/members/new-member-validation";
import { nextMemberNumber } from "@/lib/receipts/numbering";
import { writeAudit } from "@/modules/audit/write";
import { hashPassword } from "@/lib/auth";
import { checkLimit } from "@/lib/subscription";
import { ROLES } from "@/lib/constants";
import { resetToGeneratedPassword } from "@/lib/password-reset";
import { cookies } from "next/headers";
import { LOCALE_COOKIE } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { fill, passwordText } from "@/i18n/password";
import { getMobileText } from "@/i18n/mobile";
import { normalizeMobile } from "@/lib/phone";
import { findMemberNumberClash, findUserByMobile, storedForms } from "@/lib/member-numbers";
import { generateFirstPassword } from "@/lib/first-password";
import { setCredentialFlash, clearCredentialFlash } from "@/lib/credential-flash";
import { buildLoginShare, type LoginShare } from "@/modules/members/login-share";
import { appBaseUrl } from "@/lib/app-url";

export type MemberFormState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

function parse(formData: FormData) {
  return memberSchema.safeParse({
    fullName: String(formData.get("fullName") ?? ""),
    fatherName: String(formData.get("fatherName") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    alternatePhone: String(formData.get("alternatePhone") ?? ""),
    email: String(formData.get("email") ?? ""),
    address: String(formData.get("address") ?? ""),
    joinDate: String(formData.get("joinDate") ?? "") || undefined,
    status: String(formData.get("status") ?? "ACTIVE"),
    notes: String(formData.get("notes") ?? ""),
    createPortalAccount: formData.get("createPortalAccount") === "on",
    portalEmail: String(formData.get("portalEmail") ?? ""),
    portalPassword: String(formData.get("portalPassword") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
}

function todayInIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * The login for a member's mobile number. A number that already has a login
 * keeps that one login (one person, one login, in every masjid); otherwise a
 * new login is made with a password made by the system, different for every
 * member, to be sent by the admin and changed at the first sign-in. Returns
 * that password once (null when an existing login was linked). The email is
 * optional and only kept if no other login has it.
 */
async function ensureMemberLogin(
  tx: Tx,
  p: { name: string; phone: string; email?: string },
): Promise<{ userId: string; password: string | null }> {
  const existing = await findUserByMobile(tx, p.phone);
  if (existing) return { userId: existing.id, password: null };
  const emailTaken = p.email
    ? await tx.user.findFirst({ where: { email: { equals: p.email, mode: "insensitive" } }, select: { id: true } })
    : null;
  if (emailTaken) throw new Error("PORTAL_EMAIL_TAKEN");
  const password = generateFirstPassword();
  const created = await tx.user.create({
    data: {
      name: p.name,
      email: p.email ?? null,
      phone: p.phone,
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
      passwordResetAt: new Date(),
    },
  });
  return { userId: created.id, password };
}

/**
 * A member's new number becomes their login number too, but only when that
 * login is theirs alone (no staff role, no other masjid). A shared login keeps
 * its number: it belongs to the person, and is changed where they are staff.
 */
async function syncLoginNumber(tx: Tx, userId: string, phone: string): Promise<void> {
  const login = await tx.user.findUnique({
    where: { id: userId },
    select: { phone: true, _count: { select: { memberProfiles: true, memberships: true } } },
  });
  if (!login || normalizeMobile(login.phone) === phone) return;
  if (login._count.memberProfiles > 1 || login._count.memberships > 0) return;
  if (await findUserByMobile(tx, phone, userId)) throw new Error("LOGIN_PHONE_TAKEN");
  await tx.user.update({ where: { id: userId }, data: { phone } });
}

/** The form error for a number already on another member, or null. */
async function numberClashState(
  db: typeof prisma,
  masjidId: string,
  input: { phone?: string; alternatePhone?: string },
  excludeMemberId?: string,
): Promise<MemberFormState | null> {
  const clash = await findMemberNumberClash(db, masjidId, input, excludeMemberId);
  if (!clash) return null;
  const m = await getMobileText();
  const message =
    clash.kind === "same" ? m.errAltSameAsPrimary : fill(m.errNumberTaken, { no: clash.memberNo, name: clash.fullName });
  return { error: message, fieldErrors: { [clash.field]: message } };
}

function fieldErrorsOf(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] = i.message;
  return out;
}

export async function createMemberAction(_prev: MemberFormState, formData: FormData): Promise<MemberFormState> {
  const user = await requireStaff();
  assertCan(user.role, "member:write");

  const parsed = parse(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message, fieldErrors: fieldErrorsOf(parsed.error.issues) };
  }
  const input = parsed.data;

  // A join date must be a real day (2026-02-31 is not) and not in the future.
  if (input.joinDate && (!isRealDate(input.joinDate) || input.joinDate > todayInIst())) {
    const message = isRealDate(input.joinDate) ? "The join date cannot be in the future." : "This date does not exist.";
    return { error: message, fieldErrors: { joinDate: message } };
  }

  const portalEmail = input.email?.trim().toLowerCase();
  const portalPhone = input.phone;
  if (portalEmail) {
    // The same email on the login that already holds this number is the same person.
    const duplicateUser = await prisma.user.findFirst({
      where: {
        email: { equals: portalEmail, mode: "insensitive" },
        ...(portalPhone ? { NOT: { phone: { in: storedForms(portalPhone) } } } : {}),
      },
      select: { id: true },
    });
    const duplicateMember = await prisma.member.findFirst({
      where: { masjidId: user.masjidId!, email: { equals: portalEmail, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicateUser || duplicateMember) {
      return { error: "This email is already in use.", fieldErrors: { email: "Already in use" } };
    }
  }

  // One number, one member: neither number may be on another member here.
  const clash = await numberClashState(prisma, user.masjidId!, input);
  if (clash) return clash;

  try {
    const member = await prisma.$transaction(async (tx) => {
      // Check member limit before creating
      const currentMemberCount = await tx.member.count({
        where: { masjidId: user.masjidId! },
      });
      const limitCheck = await checkLimit(user.masjidId!, "members", currentMemberCount);
      if (!limitCheck.allowed) {
        throw new Error(`MEMBER_LIMIT_EXCEEDED:${limitCheck.limit}`);
      }

      // Idempotency: a repeated submission returns the original record.
      const existing = await tx.member.findFirst({
        where: { masjidId: user.masjidId!, idempotencyKey: input.idempotencyKey },
        select: { id: true, memberNo: true },
      });
      if (existing) {
        return { id: existing.id, memberNo: existing.memberNo, duplicate: true };
      }

      // Checked again inside the transaction, against a parallel save.
      if (await findMemberNumberClash(tx, user.masjidId!, input)) throw new Error("MEMBER_NUMBER_TAKEN");

      const memberNo = await nextMemberNumber(tx, user.masjidId!);

      let portalUserId: string | null = null;
      let newPassword: string | null = null;
      // The mobile number is the login. A number that already has a login
      // (the same person in another masjid, or a staff member) shares it.
      if (portalPhone) {
        const login = await ensureMemberLogin(tx, { name: input.fullName, phone: portalPhone, email: portalEmail });
        portalUserId = login.userId;
        newPassword = login.password;
      }

      const created = await tx.member.create({
        data: {
          masjidId: user.masjidId!,
          memberNo,
          fullName: input.fullName,
          fatherName: input.fatherName ?? null,
          phone: input.phone ?? null,
          alternatePhone: input.alternatePhone ?? null,
          email: input.email ? input.email.toLowerCase() : null,
          address: input.address ?? null,
          joinDate: input.joinDate ? (parseISODate(input.joinDate) ?? new Date()) : new Date(),
          status: input.status,
          notes: input.notes ?? null,
          userId: portalUserId,
          idempotencyKey: input.idempotencyKey,
        },
      });

      await writeAudit(tx, {
        masjidId: user.masjidId,
        actorUserId: user.id,
        action: "member.create",
        entityType: "Member",
        entityId: created.id,
        after: { memberNo, fullName: input.fullName },
      });

      return { ...created, newPassword };
    });

    // Shown once on the member page, to send on WhatsApp.
    if ("newPassword" in member && member.newPassword) await setCredentialFlash(member.id, member.newPassword);

    if ("duplicate" in member && member.duplicate) {
      revalidatePath("/members");
      redirect(`/members/${member.id}`);
    }

    revalidatePath("/members");
    redirect(`/members/${member.id}`);
  } catch (err) {
    if (err instanceof Error && err.message === "MEMBER_NUMBER_TAKEN") {
      return (await numberClashState(prisma, user.masjidId!, input)) ?? { error: "Could not save the member." };
    }
    if ((err instanceof Error && err.message === "PORTAL_EMAIL_TAKEN") || (err instanceof Error && "code" in err && err.code === "P2002")) {
      return { error: "This email is already in use.", fieldErrors: { email: "Already in use" } };
    }
    if (err instanceof Error && err.message.startsWith("MEMBER_LIMIT_EXCEEDED:")) {
      const limit = err.message.split(":")[1];
      return { error: `Member limit exceeded. Your plan allows a maximum of ${limit} members.` };
    }
    // Next's redirect() throws a control-flow error; rethrow it.
    if (err && typeof err === "object" && "digest" in err) throw err;
    console.error("createMemberAction failed", err);
    return { error: "Could not save the member." };
  }
}

export async function updateMemberAction(_prev: MemberFormState, formData: FormData): Promise<MemberFormState> {
  const user = await requireStaff();
  assertCan(user.role, "member:write");

  const memberId = String(formData.get("memberId") ?? "");
  const parsed = parse(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message, fieldErrors: fieldErrorsOf(parsed.error.issues) };
  }
  const input = parsed.data;

  const existing = await prisma.member.findFirst({ where: { id: memberId, masjidId: user.masjidId! } });
  if (!existing) return { error: "Member not found in this Masjid." };

  const portalEmail = input.email?.trim().toLowerCase();
  const portalPhone = input.phone;
  const linkedUserId = existing.userId;

  if (portalEmail) {
    const [duplicateUser, duplicateMember] = await Promise.all([
      prisma.user.findFirst({
        where: {
          email: { equals: portalEmail, mode: "insensitive" },
          ...(linkedUserId ? { NOT: { id: linkedUserId } } : {}),
          ...(!linkedUserId && portalPhone ? { NOT: { phone: { in: storedForms(portalPhone) } } } : {}),
        },
        select: { id: true },
      }),
      prisma.member.findFirst({
        where: {
          masjidId: user.masjidId!,
          email: { equals: portalEmail, mode: "insensitive" },
          NOT: { id: existing.id },
        },
        select: { id: true },
      }),
    ]);
    if (duplicateUser || duplicateMember) {
      return { error: "This email is already in use.", fieldErrors: { email: "Already in use" } };
    }
  }

  // One number, one member: neither number may be on another member here.
  const clash = await numberClashState(prisma, user.masjidId!, input, existing.id);
  if (clash) return clash;

  try {
    const newPassword = await prisma.$transaction(async (tx) => {
      if (await findMemberNumberClash(tx, user.masjidId!, input, existing.id)) throw new Error("MEMBER_NUMBER_TAKEN");
      let userId = existing.userId;
      let madePassword: string | null = null;
      if (portalEmail && userId) {
        const collision = await tx.user.findFirst({
          where: { email: { equals: portalEmail, mode: "insensitive" }, NOT: { id: userId } },
          select: { id: true },
        });
        if (collision) throw new Error("PORTAL_EMAIL_TAKEN");
        await tx.user.update({ where: { id: userId }, data: { email: portalEmail, name: input.fullName } });
      }
      if (userId && portalPhone) {
        await syncLoginNumber(tx, userId, portalPhone);
      } else if (!userId && portalPhone) {
        const login = await ensureMemberLogin(tx, { name: input.fullName, phone: portalPhone, email: portalEmail });
        userId = login.userId;
        madePassword = login.password;
      }

      await tx.member.update({
        where: { id: existing.id },
        data: {
          userId,
          fullName: input.fullName,
          fatherName: input.fatherName ?? null,
          phone: input.phone ?? null,
          alternatePhone: input.alternatePhone ?? null,
          email: input.email ? input.email.toLowerCase() : null,
          address: input.address ?? null,
          joinDate: input.joinDate ? (parseISODate(input.joinDate) ?? existing.joinDate) : existing.joinDate,
          status: input.status,
          notes: input.notes ?? null,
        },
      });

      await writeAudit(tx, {
        masjidId: user.masjidId,
        actorUserId: user.id,
        action: "member.update",
        entityType: "Member",
        entityId: existing.id,
        before: { fullName: existing.fullName, phone: existing.phone, status: existing.status },
        after: { fullName: input.fullName, phone: input.phone ?? null, status: input.status },
      });
      return madePassword;
    });
    if (newPassword) await setCredentialFlash(existing.id, newPassword);

    revalidatePath("/members");
    revalidatePath(`/members/${existing.id}`);
    redirect(`/members/${existing.id}`);
  } catch (err) {
    if (err instanceof Error && err.message === "MEMBER_NUMBER_TAKEN") {
      return (await numberClashState(prisma, user.masjidId!, input, existing.id)) ?? { error: "Could not update the member." };
    }
    if (err instanceof Error && err.message === "LOGIN_PHONE_TAKEN") {
      const m = await getMobileText();
      return { error: m.errLoginTaken, fieldErrors: { phone: m.errLoginTaken } };
    }
    if (err instanceof Error && err.message === "PORTAL_EMAIL_TAKEN") {
      return { error: "This email is already in use.", fieldErrors: { email: "Already in use" } };
    }
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      return { error: "This email is already in use.", fieldErrors: { email: "Already in use" } };
    }
    if (err && typeof err === "object" && "digest" in err) throw err;
    console.error("updateMemberAction failed", err);
    return { error: "Could not update the member." };
  }
}

export type ResetPasswordState = { ok?: boolean; message?: string; error?: string; share?: LoginShare };

/**
 * "Send password": a masjid admin gives a member a new password made by the
 * system (different for every member) and gets it back once, with a ready
 * WhatsApp message (portal link, mobile number as username, password). A
 * member with a number but no login yet gets one here. The member must create
 * their own password at the next sign-in (within 30 days); any lock is
 * cleared. Staff accounts are not reset from here.
 */
export async function resetMemberPasswordAction(memberId: string): Promise<ResetPasswordState> {
  const user = await requireStaff();
  const store = await cookies();
  const value = store.get(LOCALE_COOKIE)?.value;
  const p = passwordText(isLocale(value) ? value : "hi");

  if (user.role !== ROLES.ADMIN) return { error: p.errNotAllowed };

  const member = await prisma.member.findFirst({
    where: { id: String(memberId), masjidId: user.masjidId! },
    select: { id: true, fullName: true, phone: true, email: true, userId: true, masjid: { select: { name: true } } },
  });
  if (!member) return { error: p.errGeneric };

  const phone = normalizeMobile(member.phone);
  if (!phone) return { error: p.errNoPhone };

  if (member.userId) {
    const isStaff = await prisma.masjidUser.count({ where: { userId: member.userId } });
    if (isStaff > 0) return { error: p.errIsStaff };
  }

  let password: string;
  try {
    password = await prisma.$transaction(async (tx) => {
      let made: string;
      if (member.userId) {
        made = await resetToGeneratedPassword(tx, member.userId);
      } else {
        // A number with no login yet: make it (or link the login this number already has).
        const login = await ensureMemberLogin(tx, { name: member.fullName, phone, email: member.email ?? undefined });
        await tx.member.update({ where: { id: member.id }, data: { userId: login.userId } });
        made = login.password ?? (await resetToGeneratedPassword(tx, login.userId));
      }
      await writeAudit(tx, {
        masjidId: user.masjidId,
        actorUserId: user.id,
        action: "member.password_reset",
        entityType: "Member",
        entityId: member.id,
        metadata: { memberName: member.fullName },
      });
      return made;
    });
  } catch (err) {
    console.error("resetMemberPasswordAction failed", err);
    return { error: p.errGeneric };
  }

  revalidatePath("/members");
  return {
    ok: true,
    message: fill(p.resetDone, { name: member.fullName }),
    share: buildLoginShare({ name: member.fullName, masjidName: member.masjid.name, mobile: phone, password, appUrl: await appBaseUrl() }),
  };
}

/** Closes the one-time "new login" card on the member page. */
export async function dismissNewLoginAction(): Promise<void> {
  await clearCredentialFlash();
}
