import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, HandCoins, Phone, MapPin, CalendarDays, UserRound, MessageCircle, CheckCircle2 } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { formatPaise } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { Button, Card, CardBody, CardHeader, CardTitle, EmptyState, PageHeader, Badge } from "@/components/ui";
import { MemberStatusBadge, PaymentStatusBadge, PeriodStatusBadge } from "@/components/status-badges";
import { getPendingDues } from "@/modules/dues/pending";
import { whatsappReminderLink } from "@/modules/dues/reminder";
import { buildCategoryText } from "@/modules/receipts/period-label";
import { eventNamesForDues } from "@/modules/events/events";
import { readCredentialFlash } from "@/lib/credential-flash";
import { buildLoginShare } from "@/modules/members/login-share";
import { appBaseUrl } from "@/lib/app-url";
import { normalizeMobile } from "@/lib/phone";
import { getPasswordText } from "@/i18n/password";
import { NewLoginNotice } from "./new-login-notice";

export const dynamic = "force-dynamic";

export default async function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const { t } = await getDictionary();
  const { id } = await params;

  // Tenant isolation: the member must belong to the signed-in user's Masjid.
  const member = await prisma.member.findFirst({
    where: { id, masjidId: user.masjidId! },
    include: {
      user: true,
      payments: { orderBy: { paymentDate: "desc" }, take: 50 },
      duesPeriods: {
        include: {
          collectionDefinition: { select: { name: true, frequency: true } },
          allocations: { where: { payment: { status: "SUCCESS" } }, select: { allocatedAmountPaise: true } },
        },
        orderBy: { dueDate: "asc" },
      },
    },
  });

  if (!member) notFound();

  // What the member still owes, in plain words, plus a WhatsApp reminder.
  const [pending] = await getPendingDues(user.masjidId!, [member.id]);
  const masjid = await prisma.masjid.findUnique({ where: { id: user.masjidId! }, select: { name: true } });
  const reminderLink = pending ? whatsappReminderLink(pending, masjid?.name ?? "") : null;

  // A login made just now for this member: its password, shown once to send.
  const newPassword = await readCredentialFlash(member.id);
  const newMobile = normalizeMobile(member.user?.phone ?? member.phone);
  const newLogin =
    newPassword && newMobile
      ? buildLoginShare({ name: member.fullName, masjidName: masjid?.name ?? "", mobile: newMobile, password: newPassword, appUrl: await appBaseUrl() })
      : null;
  const { p: pw } = await getPasswordText();

  // Each due in plain words: "Monthly Chanda: जनवरी 2026", "Milad-un-Nabi 2027" or an event's name.
  const eventNames = await eventNamesForDues(
    user.masjidId!,
    member.duesPeriods.map((p) => ({ collectionDefinitionId: p.collectionDefinitionId, periodStart: p.periodStart })),
  );
  const dueLabel = (p: (typeof member.duesPeriods)[number]) =>
    eventNames.get(`${p.collectionDefinitionId}|${p.periodStart.getTime()}`) ??
    buildCategoryText([{ collectionDefinition: p.collectionDefinition, duesPeriod: { periodStart: p.periodStart, periodEnd: p.periodEnd } }]);

  const outstanding = member.duesPeriods.reduce((sum, p) => {
    if (p.status === "WAIVED") return sum;
    const allocated = p.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    return sum + Math.max(p.expectedAmountPaise - allocated, 0);
  }, 0);

  const totalPaid = member.payments
    .filter((p) => p.status === "SUCCESS")
    .reduce((s, p) => s + p.amountPaise, 0);

  return (
    <>
      {newLogin ? (
        <NewLoginNotice
          name={member.fullName}
          share={newLogin}
          labels={{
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
          }}
        />
      ) : null}
      <div className="mb-4">
        <Link href="/members" className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]">
          <ArrowLeft className="h-3.5 w-3.5" /> {t("members")}
        </Link>
      </div>

      <PageHeader
        title={member.fullName}
        description={`${member.memberNo}${member.fatherName ? ` · s/o ${member.fatherName}` : ""}`}
        actions={
          <>
            {can(user.role, "member:write") ? (
              <Link href={`/members/${member.id}/edit`}>
                <Button variant="secondary" size="sm">{t("edit")}</Button>
              </Link>
            ) : null}
            {can(user.role, "payment:create") ? (
              <Link href={`/collections/new?memberId=${member.id}`}>
                <Button size="sm"><HandCoins className="h-4 w-4" /> {t("newPayment")}</Button>
              </Link>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>{t("profile")}</CardTitle><MemberStatusBadge status={member.status} /></CardHeader>
            <CardBody className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("memberNo")}</p>
                  <p className="num">{member.memberNo}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("phone")}</p>
                  <p className="num">{member.phone ?? "—"}</p>
                  {member.alternatePhone ? <p className="num text-xs text-[var(--ink-muted)]">{member.alternatePhone}</p> : null}
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("address")}</p>
                  <p className="whitespace-pre-line">{member.address ?? "—"}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("startDate")}</p>
                  <p className="num">{formatDate(member.joinDate)}</p>
                </div>
              </div>
              {member.notes ? (
                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("notes")}</p>
                  <p className="whitespace-pre-line text-xs">{member.notes}</p>
                </div>
              ) : null}
              {member.userId ? <Badge tone="brand">{t("portalAccount")}</Badge> : null}
              {can(user.role, "member:view-credentials") && member.userId ? (
                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("portalCredentials")}</p>
                  <p className="text-xs text-[var(--ink)]">Email: {member.user?.email ?? "—"}</p>
                  <p className="text-xs text-[var(--ink-muted)]">Password: (hidden - reset via admin panel)</p>
                </div>
              ) : null}
            </CardBody>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Card><CardBody className="py-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("total")} {t("paid")}</p>
              <p className="num mt-1 text-lg font-semibold text-[var(--success)]">{formatPaise(totalPaid)}</p>
            </CardBody></Card>
            <Card><CardBody className="py-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{t("outstandingDues")}</p>
              <p className={`num mt-1 text-lg font-semibold ${outstanding > 0 ? "text-[var(--warning)]" : "text-[var(--ink)]"}`}>
                {formatPaise(outstanding)}
              </p>
            </CardBody></Card>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("navDues")}</CardTitle>
              <span className={`num text-lg font-bold ${pending ? "text-[var(--danger)]" : "text-[var(--success)]"}`}>
                {formatPaise(pending?.totalPaise ?? 0)}
              </span>
            </CardHeader>
            {!pending ? (
              <p className="flex items-center gap-2 px-5 pb-5 text-sm text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4" /> {t("noPendingDues")}
              </p>
            ) : (
              <div className="px-5 pb-5">
                <div className="divide-y divide-[var(--border-subtle)]">
                  {pending.groups.map((g) => (
                    <div key={g.name} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--ink)]">{g.name}</p>
                        {g.detail ? <p className="text-xs text-[var(--ink-muted)]">{g.detail}</p> : null}
                      </div>
                      <span className="num shrink-0 font-semibold text-[var(--danger)]">{formatPaise(g.amountPaise)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  {can(user.role, "payment:create") ? (
                    <Link href={`/collections/new?memberId=${member.id}`} className="flex-1">
                      <Button className="w-full"><HandCoins className="h-4 w-4" /> {t("newPayment")}</Button>
                    </Link>
                  ) : null}
                  {reminderLink ? (
                    <a href={reminderLink} target="_blank" rel="noopener noreferrer" className="flex-1">
                      <Button variant="secondary" className="w-full border-[#25D366] text-[#128C7E]">
                        <MessageCircle className="h-4 w-4" /> {t("remindWhatsApp")}
                      </Button>
                    </a>
                  ) : null}
                </div>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("dues")}</CardTitle></CardHeader>
            {member.duesPeriods.length === 0 ? (
              <EmptyState title={t("noData")} />
            ) : (
              <ul className="max-h-96 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {member.duesPeriods.map((p) => {
                  const paid = p.allocations.reduce((sum, a) => sum + a.allocatedAmountPaise, 0);
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--ink)]">{dueLabel(p)}</p>
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          {t("dueDate")}: <span className="num">{formatDate(p.dueDate)}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="num text-sm">
                          {paid > 0 && paid < p.expectedAmountPaise ? `${formatPaise(paid)} / ` : ""}
                          {formatPaise(p.expectedAmountPaise)}
                        </span>
                        <PeriodStatusBadge status={p.status} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("paymentTimeline")}</CardTitle></CardHeader>
            {member.payments.length === 0 ? (
              <EmptyState title={t("noData")} />
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {member.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <div className="min-w-0">
                      <Link href={`/receipts/${p.id}`} className="num text-sm font-medium text-[var(--brand)] hover:underline">
                        {p.receiptNo}
                      </Link>
                      <p className="num text-[11px] text-[var(--ink-muted)]">
                        {formatDateTime(p.createdAt)} · {p.mode}
                        {p.referenceNo ? ` · ${p.referenceNo}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="num text-sm font-semibold">{formatPaise(p.amountPaise)}</span>
                      <PaymentStatusBadge status={p.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
