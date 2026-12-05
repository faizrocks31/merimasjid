import Link from "next/link";
import { ArrowRight, CalendarClock, ReceiptText, Wallet, Bell, FileText, MessageCircle, CircleCheck, CircleAlert, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { HijriCard } from "./hijri-card";
import { parseHijriSettings } from "@/lib/hijri";
import { prisma } from "@/lib/db";
import { PrayerDashboard, type PrayerRow } from "./prayer-dashboard";
import { getDictionary } from "@/i18n";
import { formatPaise } from "@/lib/money";
import { formatDate, istDateTimeParts } from "@/lib/dates";
import { Button, EmptyState } from "@/components/ui";
import { PeriodStatusBadge } from "@/components/status-badges";
import { portalSummary, requirePortalMember } from "@/modules/portal/queries";
import { getMemberNotificationsUI, getUnreadNotificationCount } from "@/modules/portal/notification-queries";

export const dynamic = "force-dynamic";

export default async function PortalHome() {
  const { user, member } = await requirePortalMember();
  const { t, locale } = await getDictionary();
  const hijriRow = await prisma.masjid.findUnique({ where: { id: user.masjidId! }, select: { hijriSettings: true } });
  const summary = await portalSummary(member.id, user.masjidId!, locale);
  const unreadCount = await getUnreadNotificationCount(member.id, user.masjidId!);
  const notifications = await getMemberNotificationsUI(member.id, user.masjidId!, locale);

  const m = member.masjid;
  const updatedAt = m.prayerTimesUpdatedAt ? istDateTimeParts(m.prayerTimesUpdatedAt) : null;
  const prayerRows: PrayerRow[] = (["fajrTime", "sunriseTime", "dhuhrTime", "asrTime", "maghribTime", "ishaTime", "jummahTime"] as const)
    .map((key) => ({ key, label: t(key), time: m[key] ?? null }));

  const paidCount = summary.payments.filter((p) => p.status === "SUCCESS").length;
  const pending = summary.outstandingPaise > 0;
  // Same tile colours as the admin dashboard quick actions.
  const tiles = [
    { href: "/portal/dues", label: t("viewDues"), Icon: CalendarClock, tile: "bg-rose-50 text-rose-600" },
    { href: "/portal/receipts", label: t("viewReceipts"), Icon: ReceiptText, tile: "bg-emerald-50 text-emerald-700" },
    { href: "/portal/notifications", label: t("viewNotifications"), Icon: Bell, tile: "bg-amber-50 text-amber-600" },
    { href: "/portal/profile", label: t("profile"), Icon: UserRound, tile: "bg-indigo-50 text-indigo-600" },
  ];
  const card = "rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)]";

  return (
    <div className="space-y-4">
      {/* Brand hero, like the admin "today" card */}
      <section className="relative overflow-hidden rounded-2xl bg-[var(--brand)] p-4 text-white shadow-md">
        <div className="pointer-events-none absolute -end-8 -top-8 h-32 w-32 rounded-full bg-white/10" />
        <p className="text-sm text-white/80 [overflow-wrap:anywhere]">{member.masjid.name}</p>
        <p className="mt-0.5 text-2xl font-bold leading-tight">{member.fullName}</p>
        <p className="num mt-0.5 text-sm text-white/80">{member.memberNo}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link href="/portal/receipts" className="rounded-xl bg-white px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><CircleCheck className="h-4 w-4" /> {t("portalPaidLabel")}</p>
            <p className="num text-xl font-bold text-emerald-600">{formatPaise(summary.paidPaise)}</p>
            <p className="text-[13px] text-[var(--ink-muted)]">{paidCount} {t("receipts").toLowerCase()}</p>
          </Link>
          <Link href="/portal/dues" className="rounded-xl bg-white px-3 py-2.5">
            <p className={cn("flex items-center gap-1.5 text-sm font-semibold", pending ? "text-red-700" : "text-emerald-700")}><CircleAlert className="h-4 w-4" /> {t("portalPendingLabel")}</p>
            <p className={cn("num text-xl font-bold", pending ? "text-red-600" : "text-emerald-600")}>{formatPaise(summary.outstandingPaise)}</p>
            <p className="text-[13px] text-[var(--ink-muted)]">{summary.open.length} {t("dues").toLowerCase()}</p>
          </Link>
        </div>
      </section>

      <HijriCard settings={parseHijriSettings(hijriRow?.hijriSettings)} locale={locale} />

      {prayerRows.some((r) => r.time) && (
        <PrayerDashboard
          rows={prayerRows}
          title={t("prayerTimes")}
          updated={updatedAt ? t("prayerTimesLastUpdated").replace("{date}", updatedAt.date).replace("{time}", updatedAt.time) : null}
          labels={{ next: t("portalNextPrayer"), left: t("portalTimeLeft"), now: t("portalNow"), hrs: t("portalHrs"), min: t("portalMin"), sec: t("portalSec") }}
        />
      )}

      {/* Quick actions, admin tile style */}
      <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-4">
        {tiles.map(({ href, label, Icon, tile }) => (
          <Link key={href} href={href} className={cn(card, "flex min-w-0 flex-col items-center gap-1.5 px-1 py-3 text-center active:border-[var(--brand)] hover:border-[var(--brand)]")}>
            <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl", tile)}><Icon className="h-5 w-5" /></span>
            <span className="text-[13px] font-bold leading-tight text-[var(--ink)]">{label}</span>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cn(card, "overflow-hidden")}>
          <header className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <h2 className="flex min-w-0 items-center gap-2 text-base font-bold leading-tight"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600"><CalendarClock className="h-4 w-4" /></span>{t("dues")}</h2>
            <Link href="/portal/dues" className="flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-[var(--brand)]">{t("viewAll")} <ArrowRight className="h-4 w-4 rtl:rotate-180" /></Link>
          </header>
          {summary.open.length === 0 ? (
            <EmptyState title={t("noData")} description={t("paid")} />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {summary.open.slice(0, 4).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 border-s-[3px] border-s-red-500 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold">{p.title}</p>
                    <p className="num text-sm text-[var(--ink-muted)]">{p.periodLabel || `${formatDate(p.periodStart)} – ${formatDate(p.periodEnd)}`}</p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="num text-base font-bold text-red-600">{formatPaise(p.outstandingPaise)}</p>
                    <PeriodStatusBadge status={p.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={cn(card, "overflow-hidden")}>
          <header className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <h2 className="flex min-w-0 items-center gap-2 text-base font-bold leading-tight"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600"><Bell className="h-4 w-4" /></span>{t("inAppNotifications")}{unreadCount > 0 && <span className="rounded-full bg-red-600 px-2 text-xs font-bold text-white">{unreadCount}</span>}</h2>
            <Link href="/portal/notifications" className="flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-[var(--brand)]">{t("viewAll")} <ArrowRight className="h-4 w-4 rtl:rotate-180" /></Link>
          </header>
          {notifications.length === 0 ? (
            <EmptyState title={t("portalNoNotifications")} description={t("portalNoNotificationsDesc")} />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {notifications.slice(0, 4).map((n) => {
                const meta = {
                  payment_received: { Icon: CircleCheck, c: "bg-emerald-50 text-emerald-700", l: t("portalPaymentReceived") },
                  dues_reminder: { Icon: CalendarClock, c: "bg-rose-50 text-rose-600", l: t("portalDuesReminder") },
                  announcement: { Icon: MessageCircle, c: "bg-sky-50 text-sky-700", l: t("portalAnnouncement") },
                  expense_approved: { Icon: FileText, c: "bg-indigo-50 text-indigo-600", l: t("portalExpenseApproved") },
                }[n.template as string] ?? { Icon: Bell, c: "bg-slate-100 text-slate-700", l: "" };
                return (
                  <li key={n.id} className="flex items-start gap-3 px-4 py-3">
                    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", meta.c)}><meta.Icon className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[15px] font-semibold">{meta.l}</p>
                        <span className="num shrink-0 text-[13px] text-[var(--ink-muted)]">{formatDate(new Date(n.createdAt))}</span>
                      </div>
                      {n.purpose ? (
                        <p className="mt-0.5 text-sm font-medium [overflow-wrap:anywhere]">{n.purpose}{n.amountText ? <span className="text-[var(--ink-muted)]"> · <span className="num">{n.amountText}</span></span> : null}</p>
                      ) : (
                        <p className="mt-0.5 line-clamp-2 text-sm">{(n.body ?? n.title ?? "").replace(/<[^>]+>/g, "")}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cfe6da] bg-[var(--success-soft)] px-4 py-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-white"><Wallet className="h-5 w-5" /></span>
          <div>
            <p className="text-[15px] font-semibold">{t("thankYou")}</p>
            <p className="text-sm text-[var(--ink-muted)]">{t("taxNote")}</p>
          </div>
        </div>
        <Link href="/portal/receipts"><Button size="sm" variant="secondary"><ReceiptText className="h-4 w-4" /> {t("myReceipts")}</Button></Link>
      </section>
    </div>
  );
}
