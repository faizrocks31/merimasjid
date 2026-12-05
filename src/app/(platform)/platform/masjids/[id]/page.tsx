import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Edit, UserPlus, AlertTriangle, Mail, Phone, MapPin } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getPlatformDictionary, pickStrings, MASJID_ACTION_KEYS } from "@/i18n/platform";
import { Card, CardHeader, CardTitle, CardBody, Badge, Button } from "@/components/ui";
import { passwordText } from "@/i18n/password";
import { passwordStatus } from "@/lib/password-policy";
import { ResetPasswordButton } from "@/components/reset-password-button";
import { MasjidActions } from "../../platform-masjid-actions";
import { planSummary, statusLabel, statusTone, formatDate } from "../../masjid-summary";

export const dynamic = "force-dynamic";

export default async function MasjidDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) redirect("/dashboard");

  const { id } = await params;
  const { locale, t } = await getPlatformDictionary();

  const masjid = await prisma.masjid.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          members: true,
          payments: true,
          collectionDefinitions: true,
          expenseCategories: true,
          plans: true,
        },
      },
      // The platform owner's own membership is not this masjid's staff.
      users: {
        where: { role: { not: ROLES.SUPER_ADMIN } },
        include: {
          user: {
            select: {
              id: true, name: true, email: true, phone: true, lastLoginAt: true,
              mustChangePassword: true, passwordResetAt: true, lockedUntil: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!masjid) redirect("/platform");

  const plan = await planSummary(t, masjid.id);
  const deleted = masjid.deletedAt !== null;
  const hasAdmin = masjid.users.some((u) => u.role === "ADMIN" && u.status === "ACTIVE");
  const pw = passwordText(locale);
  const resetLabels = {
    resetPassword: pw.resetPassword,
    resetTitle: pw.resetTitle,
    resetBody: pw.resetBody,
    resetConfirm: pw.resetConfirm,
    resetCancel: pw.resetCancel,
    errGeneric: pw.errGeneric,
  };
  const months = t("months").split(",");
  const daysLeft = daysUntil(plan.endsAt);

  return (
    <>
      <Link href="/platform" className="mb-3 inline-flex items-center gap-1 text-sm text-[var(--ink-muted)] hover:text-[var(--brand)]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t("navMasjids")}
      </Link>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">{masjid.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={statusTone(masjid.status)}>{statusLabel(t, masjid.status)}</Badge>
            <Badge tone={plan.tone}>
              {plan.badge}
            </Badge>
            <span className="font-mono text-sm text-[var(--brand)]">{masjid.receiptPrefix}</span>
          </div>
        </div>
        {!deleted ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/platform/masjids/${masjid.id}/edit`}>
              <Button variant="secondary" size="sm">
                <Edit className="h-4 w-4" aria-hidden="true" /> {t("edit")}
              </Button>
            </Link>
            <MasjidActions
              masjidId={masjid.id}
              name={masjid.name}
              status={masjid.status}
              labels={pickStrings(t, MASJID_ACTION_KEYS)}
            />
          </div>
        ) : null}
      </div>

      {deleted ? <Notice tone="neutral" text={t("deletedBanner")} /> : null}
      {!deleted && masjid.status === "FROZEN" ? <Notice tone="info" text={t("frozenBanner")} /> : null}
      {!deleted && masjid.status === "SUSPENDED" ? <Notice tone="warning" text={t("suspendedBanner")} /> : null}
      {!deleted && !hasAdmin ? (
        <Notice
          tone="danger"
          text={t("noAdminBanner")}
          action={
            <Link
              href={`/platform/masjids/new/step2?masjidId=${masjid.id}`}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3 text-sm font-medium text-white"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" /> {t("createAdmin")}
            </Link>
          }
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("subscription")}</CardTitle>
          </CardHeader>
          <CardBody>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
              <Item label={t("detailPlan")} value={plan.planName} />
              <Item label={t("detailPlanStatus")} value={plan.statusLabel} />
              <Item
                label={t("detailEndsAt")}
                value={formatDate(plan.endsAt, locale)}
                sub={
                  daysLeft === null
                    ? undefined
                    : daysLeft >= 0
                      ? t("daysLeft", { days: daysLeft })
                      : t("expiredOn", { date: formatDate(plan.endsAt, locale) })
                }
              />
              <Item
                label={t("detailPrice")}
                value={plan.pricePaise > 0 ? `₹${(plan.pricePaise / 100).toLocaleString("en-IN")}${t("perMonth")}` : t("free")}
              />
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("counts")}</CardTitle>
          </CardHeader>
          <CardBody>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Item label={t("colMembers")} value={String(masjid._count.members)} />
              <Item label={t("colPayments")} value={String(masjid._count.payments)} />
              <Item label={t("collectionTypes")} value={String(masjid._count.collectionDefinitions)} />
              <Item label={t("expenseCategories")} value={String(masjid._count.expenseCategories)} />
            </dl>
          </CardBody>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>{t("details")}</CardTitle>
          </CardHeader>
          <CardBody className="space-y-2.5 text-sm">
            <Line icon={<Phone className="h-4 w-4" />} text={masjid.phone ?? "—"} href={masjid.phone ? `tel:${masjid.phone}` : undefined} />
            <Line icon={<Mail className="h-4 w-4" />} text={masjid.email ?? "—"} href={masjid.email ? `mailto:${masjid.email}` : undefined} />
            <Line icon={<MapPin className="h-4 w-4" />} text={masjid.address ?? t("noAddress")} />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--border-subtle)] pt-3">
              <Item label={t("financialYear")} value={months[masjid.financialYearStartMonth - 1] ?? "—"} />
              <Item label={t("slug")} value={masjid.slug} mono />
            </dl>
            {masjid.receiptFooter ? <p className="border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--ink-muted)]">{masjid.receiptFooter}</p> : null}
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("staffTitle")}</CardTitle>
          </CardHeader>
          {masjid.users.length === 0 ? (
            <CardBody>
              <p className="text-sm text-[var(--ink-muted)]">{t("noStaff")}</p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {masjid.users.map((mu) => (
                <li key={mu.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--ink)]">{mu.user.name}</p>
                    <p className="truncate text-xs text-[var(--ink-muted)]">
                      {mu.user.email}
                      {mu.user.phone ? ` · ${mu.user.phone}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                    <Badge tone={mu.role === "ADMIN" ? "brand" : "neutral"}>{mu.role}</Badge>
                    {mu.status !== "ACTIVE" ? <Badge tone="neutral">{mu.status}</Badge> : null}
                    {mu.role === "ADMIN" ? (
                      <Badge tone={passwordStatus(mu.user) === "locked" ? "danger" : passwordStatus(mu.user) === "notChanged" ? "warning" : "success"}>
                        {{ locked: pw.statusLocked, notChanged: pw.statusNotChanged, changed: pw.statusChanged }[passwordStatus(mu.user)]}
                      </Badge>
                    ) : null}
                    <span>
                      {t("colLastLogin")}: {mu.user.lastLoginAt ? formatDate(mu.user.lastLoginAt, locale) : t("never")}
                    </span>
                    {mu.role === "ADMIN" && mu.status === "ACTIVE" && !deleted ? (
                      <ResetPasswordButton
                        target={{ kind: "admin", masjidId: masjid.id, userId: mu.user.id }}
                        name={mu.user.name}
                        labels={resetLabels}
                      />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function Item({ label, value, sub, mono }: { label: string; value: string; sub?: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">{label}</dt>
      <dd className={`mt-0.5 truncate font-semibold text-[var(--ink)] ${mono ? "font-mono text-sm" : ""}`}>{value}</dd>
      {sub ? <dd className="text-xs text-[var(--ink-muted)]">{sub}</dd> : null}
    </div>
  );
}

function Line({ icon, text, href }: { icon: React.ReactNode; text: string; href?: string }) {
  const body = (
    <>
      <span className="shrink-0 text-[var(--ink-muted)]" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 break-words">{text}</span>
    </>
  );
  return href ? (
    <a href={href} className="flex items-start gap-2 text-[var(--brand)] hover:underline">
      {body}
    </a>
  ) : (
    <p className="flex items-start gap-2 text-[var(--ink)]">{body}</p>
  );
}

function Notice({ tone, text, action }: { tone: "warning" | "danger" | "neutral" | "info"; text: string; action?: React.ReactNode }) {
  const cls =
    tone === "danger"
      ? "border-[#f0cfcf] bg-[var(--danger-soft)] text-[var(--danger)]"
      : tone === "warning"
        ? "border-[#efdcb8] bg-[var(--warning-soft)] text-[var(--warning)]"
        : tone === "info"
          ? "border-[#c9dcef] bg-[#eaf2fb] text-[#255a8f]"
        : "border-[var(--border-subtle)] bg-white text-[var(--ink-muted)]";
  return (
    <div className={`mb-4 flex flex-col gap-3 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${cls}`}>
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {text}
      </p>
      {action}
    </div>
  );
}

/** Whole days from today to `date` (negative once it has passed). Server-rendered, once per request. */
function daysUntil(date: Date | null): number | null {
  if (!date) return null;
  return Math.ceil((new Date(date).getTime() - new Date().getTime()) / 86_400_000);
}
