import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui";
import { passwordText } from "@/i18n/password";
import { passwordStatus } from "@/lib/password-policy";
import { ROLES } from "@/lib/constants";
import { MembersPageClient } from "./members-client";

export const dynamic = "force-dynamic";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; size?: string }>;
}) {
  const user = await requireStaff();
  const { t, locale } = await getDictionary();
  const pw = passwordText(locale);
  const params = await searchParams;
  const status = params.status === "INACTIVE" ? "INACTIVE" : params.status === "ACTIVE" ? "ACTIVE" : undefined;

  // Fetch all members (with dues info) for client-side search and the
  // status filter; the header count stays the number of ACTIVE members.
  const [members, total] = await Promise.all([
    prisma.member.findMany({
      where: { masjidId: user.masjidId! },
      orderBy: { createdAt: "desc" },
      take: 2000,
      include: {
        user: { select: { mustChangePassword: true, passwordResetAt: true, lockedUntil: true } },
        _count: { select: { payments: true } },
        duesPeriods: {
          where: { status: { in: ["PENDING", "PARTIAL"] } },
          select: { expectedAmountPaise: true, allocations: { where: { payment: { status: "SUCCESS" } }, select: { allocatedAmountPaise: true } } },
        },
      },
    }),
    prisma.member.count({ where: { masjidId: user.masjidId!, status: "ACTIVE" } }),
  ]);
  // Staff who are also members keep the password they chose; they are not reset here.
  const staffIds = new Set(
    (await prisma.masjidUser.findMany({
      where: { userId: { in: members.map((m) => m.userId).filter((id): id is string => !!id) } },
      select: { userId: true },
    })).map((u) => u.userId),
  );

  // Transform members for client component
  const memberOptions = members.map((m) => {
    const outstanding = m.duesPeriods.reduce((sum, p) => {
      const allocated = p.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
      return sum + Math.max(p.expectedAmountPaise - allocated, 0);
    }, 0);
    return {
      id: m.id,
      memberNo: m.memberNo,
      fullName: m.fullName,
      phone: m.phone,
      fatherName: m.fatherName,
      status: m.status,
      joinDate: m.joinDate.toISOString().split("T")[0],
      outstanding,
      password: !m.user || (m.userId && staffIds.has(m.userId)) ? ("none" as const) : passwordStatus(m.user),
      // A member with a mobile number can be sent a password; one without a
      // login yet gets it made then. No number, no portal.
      canReset: Boolean(m.phone && !(m.userId && staffIds.has(m.userId))),
    };
  });

  // Page and page size come from the URL so a refresh keeps the place.
  const pageSizeParam = Number(params.size);
  const defaultPageSize = [10, 25, 50, 100].includes(pageSizeParam) ? pageSizeParam : 10;
  const totalPages = Math.max(1, Math.ceil(memberOptions.length / defaultPageSize));
  const defaultPage = Math.min(Math.max(1, Math.floor(Number(params.page)) || 1), totalPages);

  return (
    <>
      <MembersPageClient
        labels={{
          members: t("members"),
          newMember: t("newMember"),
          searchMember: t("searchMember"),
          status: t("status"),
          viewAll: t("viewAll"),
          noResults: t("noResults"),
          searchMembers: t("searchMembers"),
          memberNo: t("memberNo"),
          name: t("name"),
          phone: t("phone"),
          date: t("date"),
          dues: t("dues"),
          active: t("active"),
          inactive: t("inactive"),
          show: t("show"),
          perPage: t("perPage"),
          back: t("back"),
          pagePrevious: t("pagePrevious"),
          pageNext: t("pageNext"),
          pageShowing: t("pageShowing"),
        }}
        initialMembers={memberOptions}
        total={total}
        canWrite={can(user.role, "member:write")}
        canReset={user.role === ROLES.ADMIN}
        passwordLabels={{
          column: pw.passwordColumn,
          notChanged: pw.statusNotChanged,
          locked: pw.statusLocked,
          changed: pw.statusChanged,
          none: pw.statusNoLogin,
          reset: {
            resetPassword: pw.resetPassword,
            resetTitle: pw.resetTitle,
            resetBody: pw.resetBody,
            resetConfirm: pw.resetConfirm,
            resetCancel: pw.resetCancel,
            errGeneric: pw.errGeneric,
          },
          send: {
            sendPassword: pw.sendPassword,
            sendTitle: pw.sendTitle,
            sendBody: pw.sendBody,
            sendConfirm: pw.sendConfirm,
            sendDone: pw.sendDone,
            sendHint: pw.sendHint,
            sendWhatsapp: pw.sendWhatsapp,
            sendCopy: pw.sendCopy,
            sendCopied: pw.sendCopied,
            sendClose: pw.sendClose,
            sendUsername: pw.sendUsername,
            sendPasswordLabel: pw.sendPasswordLabel,
          },
        }}
        initialStatusFilter={status ?? ""}
        initialPage={defaultPage}
        initialPageSize={defaultPageSize}
        totalPages={totalPages}
        isSearching={false}
      />
    </>
  );
}