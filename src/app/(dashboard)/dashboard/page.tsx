import Link from "next/link";
import { ArrowRight, HandCoins, Users, AlertTriangle, Wallet, CalendarPlus, BellRing, MessageCircle, Check, Landmark } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { formatPaise } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import {
  collectionSummary, expenseSummary, monthlyTrend, outstandingDues, ranges, accountBalances,
} from "@/modules/reports/queries";
import { prisma } from "@/lib/db";
import { Card, CardBody, CardHeader, CardTitle, PageHeader, StatCard, EmptyState, Button } from "@/components/ui";
import { ExpenseStatusBadge, PaymentStatusBadge } from "@/components/status-badges";
import { CollectionTrend } from "@/components/charts/collection-trend";
import { getPendingDues } from "@/modules/dues/pending";
import { whatsappReminderLink } from "@/modules/dues/reminder";
import { missingMonthlyDues, setupProgress } from "@/modules/dashboard/todo";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireStaff();
  const { t, locale } = await getDictionary();
  const masjidId = user.masjidId!;
  const r = ranges();

  const yearRange = { from: r.year.start, toExclusive: r.year.end };
  const [today, month, year, dues, monthExpenses, yearExpenses, trend, recentPayments, recentExpenses, memberCount] = await Promise.all([
    collectionSummary(masjidId, r.today),
    collectionSummary(masjidId, r.month),
    collectionSummary(masjidId, yearRange),
    outstandingDues(masjidId),
    expenseSummary(masjidId, r.month),
    expenseSummary(masjidId, yearRange),
    monthlyTrend(masjidId, 6),
    prisma.payment.findMany({
      where: { masjidId },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { donorMember: { select: { id: true, fullName: true } } },
    }),
    prisma.expense.findMany({
      where: { masjidId, approvalStatus: "APPROVED" },
      orderBy: { date: "desc" },
      take: 8,
      include: { category: { select: { name: true } } },
    }),
    prisma.member.count({ where: { masjidId, status: "ACTIVE" } }),
  ]);
  const [pendingAll, missing, setup, balances] = await Promise.all([
    getPendingDues(masjidId),
    can(user.role, "collection:write") ? missingMonthlyDues(masjidId) : Promise.resolve([]),
    setupProgress(masjidId),
    accountBalances(masjidId),
  ]);
  const funds = balances.filter((b) => b.accountType === "FUND");
  const amanat = balances.filter((b) => b.accountType === "AMANAT");
  const topPending = pendingAll.slice(0, 5);
  const masjidName = user.masjid?.name ?? "";
  const monthName = (year: number, month: number) =>
    new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : locale === "ur" ? "ur-IN" : "en-IN", { month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(Date.UTC(year, month, 1)));
  const setupDone = setup.filter((x) => x.done).length;
  // Friday in India: show a shortcut to record the Jumma collection.
  const isFridayIst = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" }).format(new Date()) === "Fri";
  const fill = (tpl: string, v: Record<string, string | number>) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

  // Big shortcuts for the three everyday jobs.
  const quick = [
    { href: "/collections/new", title: t("receivePayment"), sub: t("quickPaySub"), Icon: HandCoins, tile: "bg-emerald-50 text-emerald-700", show: can(user.role, "payment:create") },
    { href: "/expenses", title: t("navAddExpense"), sub: t("quickExpenseSub"), Icon: Wallet, tile: "bg-rose-50 text-rose-700", show: can(user.role, "expense:create") },
    { href: "/collections/generate", title: t("navGenerateDues"), sub: t("quickDuesSub"), Icon: CalendarPlus, tile: "bg-indigo-50 text-indigo-700", show: can(user.role, "collection:write") },
  ].filter((q) => q.show);

  // Phones: three small tiles. "Receive payment" lives in the bottom bar,
  // so its place goes to the Jumma collection.
  const quickMobile = [
    { href: "/expenses", title: t("navAddExpense"), Icon: Wallet, tile: "bg-rose-50 text-rose-700", show: can(user.role, "expense:create") },
    { href: "/collections/generate", title: t("navGenerateDues"), Icon: CalendarPlus, tile: "bg-indigo-50 text-indigo-700", show: can(user.role, "collection:write") },
    { href: "/collections/jumma", title: t("navJumma"), Icon: Landmark, tile: "bg-emerald-50 text-emerald-700", show: can(user.role, "payment:create") },
  ].filter((q) => q.show);
  const todayLabel = new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : locale === "ur" ? "ur-IN" : "en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }).format(new Date());
  // Bigger tap area for the small "view all" links on phones.
  const viewAllCls = "-my-2 px-1 py-2 text-xs font-medium text-[var(--brand)] hover:underline lg:text-[11px]";

  // Balance for the financial year: net collection minus approved expenses.
  const netMovement = year.netPaise - yearExpenses.totalPaise;

  type RecentRow =
    | { kind: "payment"; date: Date; p: (typeof recentPayments)[number] }
    | { kind: "expense"; date: Date; e: (typeof recentExpenses)[number] };
  const recent: RecentRow[] = [
    ...recentPayments.map((p) => ({ kind: "payment" as const, date: p.paymentDate, p })),
    ...recentExpenses.map((e) => ({ kind: "expense" as const, date: e.date, e })),
  ]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 8);

  return (
    <>
      {/* Phones and tablets (bottom-bar layout): short header, the bottom bar has the payment button */}
      <div className="mb-4 flex items-baseline justify-between gap-3 lg:hidden">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">{t("dashboard")}</h1>
        <span className="num text-xs text-[var(--ink-muted)]">{todayLabel}</span>
      </div>
      <div className="hidden lg:block">
        <PageHeader
          title={t("dashboard")}
          description={`${user.masjid?.name ?? ""} · ${t("thisMonth")}`}
          actions={
            can(user.role, "payment:create") ? (
              <Link href="/collections/new">
                <Button size="sm">
                  <HandCoins className="h-4 w-4" /> {t("newPayment")}
                </Button>
              </Link>
            ) : null
          }
        />
      </div>

      {/* Sections are ordered differently on phones (order-*) and desktop (lg:order-*). */}
      <div className="flex flex-col gap-4">
      {setupDone < setup.length ? (
        <Card className="order-1 lg:order-1">
          <CardBody className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-base font-bold text-[var(--ink)]">{t("setupTitle")}</p>
              <span className="num text-xs text-[var(--ink-muted)]">{fill(t("setupDone"), { done: setupDone, total: setup.length })}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface)]">
              <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${(setupDone / setup.length) * 100}%` }} />
            </div>
            <ul className="divide-y divide-[var(--border-subtle)]">
              {setup.map((step) => (
                <li key={step.key} className="flex items-center gap-3 py-2">
                  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", step.done ? "bg-[var(--brand)] text-white" : "border-2 border-[var(--border-subtle)]")}>
                    {step.done ? <Check className="h-3.5 w-3.5" /> : null}
                  </span>
                  <span className={cn("flex-1 text-sm", step.done ? "text-[var(--ink-muted)] line-through" : "text-[var(--ink)]")}>{t(step.key as "setupMasjid")}</span>
                  {!step.done ? (
                    <Link href={step.href} className="-my-2 py-2 text-xs font-semibold text-[var(--brand)] hover:underline">
                      {t("setupGo")} →
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      {quick.length > 0 ? (
        <div className="hidden gap-3 lg:order-2 lg:grid lg:grid-cols-3">
          {quick.map(({ href, title, sub, Icon, tile }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 transition-colors hover:border-[var(--brand)]"
            >
              <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl", tile)}>
                <Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-bold text-[var(--ink)]">{title}</span>
                <span className="block truncate text-xs text-[var(--ink-muted)]">{sub}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}

      {isFridayIst && can(user.role, "payment:create") ? (
        <div className="order-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cfe6da] bg-[var(--success-soft)] px-4 py-3 lg:order-3">
          <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-[var(--success)]">
            <Landmark className="h-4 w-4 shrink-0" /> {t("jummaToday")}
          </p>
          <Link href="/collections/jumma">
            <Button size="sm">{t("jummaRecord")} →</Button>
          </Link>
        </div>
      ) : null}

      {missing.length > 0 ? (
        <div className="order-3 space-y-3 lg:order-4">
          {missing.map((m) => (
            <div key={m.collectionId} className="flex items-center justify-between gap-3 rounded-2xl border border-[#f3d58b] bg-[#fff8db] px-3 py-2.5 sm:px-4 sm:py-3">
              <p className="flex min-w-0 flex-1 items-center gap-2 text-[13px] leading-snug text-[#6b5200] sm:text-sm">
                <BellRing className="h-4 w-4 shrink-0" />
                <span>{fill(t("createDuesReminder"), { month: monthName(m.year, m.month), name: m.collectionName })}</span>
              </p>
              <Link href={`/collections/generate?collection=${m.collectionId}&slot=${m.slot}`} className="shrink-0">
                <Button size="sm" className="bg-[#b08900] hover:bg-[#8f6f00]">{t("createNow")} →</Button>
              </Link>
            </div>
          ))}
        </div>
      ) : null}

      {/* Phones: one summary card with today first, then four small figures */}
      <div className="order-4 space-y-2 lg:hidden">
        <div className="rounded-2xl bg-[var(--brand)] p-4 text-white">
          <p className="text-xs text-white/80">{t("todayCollection")} · {today.count} {t("transactions").toLowerCase()}</p>
          <p className="num mt-0.5 text-3xl font-bold">{formatPaise(today.netPaise)}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-white/10 px-3 py-2">
              <p className="text-[11px] text-white/80">{t("thisMonth")}</p>
              <p className="num text-base font-semibold">{formatPaise(month.netPaise)}</p>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2">
              <p className="text-[11px] text-white/80">{t("balance")} · {t("thisYear")}</p>
              <p className="num text-base font-semibold">{formatPaise(netMovement)}</p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: t("thisYear"), value: formatPaise(year.netPaise), bar: "border-s-[var(--brand)]" },
            { label: t("outstandingDues"), value: formatPaise(dues.totalPaise), bar: "border-s-[var(--warning)]" },
            { label: t("expensesThisYear"), value: formatPaise(yearExpenses.totalPaise), bar: "border-s-[var(--danger)]" },
            { label: `${t("active")} ${t("members").toLowerCase()}`, value: String(memberCount), bar: "border-s-[var(--ink-muted)]" },
          ].map((s) => (
            <div key={s.label} className={cn("min-w-0 rounded-xl border border-[var(--border-subtle)] border-s-[3px] bg-[var(--surface-raised)] px-3 py-2.5", s.bar)}>
              <p className="truncate text-[11px] text-[var(--ink-muted)]">{s.label}</p>
              <p className="num mt-0.5 text-lg font-semibold text-[var(--ink)]">{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="hidden gap-3 lg:order-5 lg:grid lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label={t("todayCollection")} value={formatPaise(today.netPaise)} sub={`${today.count} ${t("transactions").toLowerCase()}`} tone="brand" />
        <StatCard label={t("thisMonth")} value={formatPaise(month.netPaise)} sub={`${t("grossCollection")}: ${formatPaise(month.grossPaise)}`} tone="success" />
        <StatCard label={t("thisYear")} value={formatPaise(year.netPaise)} sub={`${t("reversals")}: ${formatPaise(year.reversedPaise)}`} />
        <StatCard label={t("outstandingDues")} value={formatPaise(dues.totalPaise)} sub={`${dues.periods} ${t("dues").toLowerCase()}`} tone="warning" />
        <StatCard label={t("expensesThisYear")} value={formatPaise(yearExpenses.totalPaise)} sub={`${yearExpenses.count} ${t("expenses").toLowerCase()} · ${t("thisMonth")}: ${formatPaise(monthExpenses.totalPaise)}`} tone="danger" />
        <StatCard label={t("balance")} value={formatPaise(netMovement)} sub={`${t("thisYear")} · ${t("netCash")}`} tone={netMovement >= 0 ? "brand" : "danger"} />
      </div>

      {quickMobile.length > 0 ? (
        <div className="order-5 grid grid-cols-3 gap-2 lg:hidden">
          {quickMobile.map(({ href, title, Icon, tile }) => (
            <Link
              key={href}
              href={href}
              className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-1 py-3 text-center active:border-[var(--brand)]"
            >
              <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl", tile)}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-xs font-bold leading-tight text-[var(--ink)]">{title}</span>
            </Link>
          ))}
        </div>
      ) : null}

      {funds.length + amanat.length > 0 ? (
        <>
          <div className="hidden gap-3 lg:order-6 lg:grid lg:grid-cols-2">
            {[
              { list: funds, title: t("accountFund"), hint: t("accountFundHint"), tone: "text-indigo-700 bg-indigo-50" },
              { list: amanat, title: t("accountAmanat"), hint: t("accountAmanatHint"), tone: "text-pink-700 bg-pink-50" },
            ]
              .filter((g) => g.list.length > 0)
              .map((g) => (
                <Card key={g.title}>
                  <CardBody className="space-y-2">
                    <div>
                      <p className="text-sm font-bold text-[var(--ink)]">{g.title}</p>
                      <p className="text-[11px] text-[var(--ink-muted)]">{g.hint}</p>
                    </div>
                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {g.list.map((b) => (
                        <li key={b.id} className="flex items-center justify-between gap-3 py-2">
                          <span className="text-sm text-[var(--ink)]">{b.name}</span>
                          <span className={cn("num rounded-full px-2.5 py-0.5 text-sm font-semibold", g.tone)}>
                            {formatPaise(b.collectedPaise - b.spentPaise)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </Card>
              ))}
          </div>

          {/* Phones: funds and amanat together in one card */}
          <Card className="order-8 lg:hidden">
            <ul className="divide-y divide-[var(--border-subtle)]">
              {[
                ...funds.map((b) => ({ b, group: t("accountFund"), tone: "text-indigo-700 bg-indigo-50" })),
                ...amanat.map((b) => ({ b, group: t("accountAmanat"), tone: "text-pink-700 bg-pink-50" })),
              ].map(({ b, group, tone }) => (
                <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">{b.name}</p>
                    <p className="truncate text-[11px] text-[var(--ink-muted)]">{group}</p>
                  </div>
                  <span className={cn("num shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold", tone)}>
                    {formatPaise(b.collectedPaise - b.spentPaise)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}

      {/* grid-cols-1 + min-w-0: long group names must not widen the page on phones */}
      <div className="order-6 grid grid-cols-1 gap-4 lg:order-7 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("topPending")}</CardTitle>
            <Link href="/collections/due-status" className={viewAllCls}>
              {t("viewAll")}
            </Link>
          </CardHeader>
          {topPending.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-[var(--success)]">{t("noPendingDues")}</p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] px-4 pb-2 sm:px-5">
              {topPending.map((p) => {
                const wa = whatsappReminderLink(p, masjidName);
                return (
                  <li key={p.memberId} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <Link href={`/members/${p.memberId}`} className="block truncate py-0.5 text-sm font-semibold text-[var(--ink)] hover:underline">{p.fullName}</Link>
                      <p className="truncate text-[11px] text-[var(--ink-muted)]">
                        {p.memberNo} · {p.groups.map((g) => (g.detail ? `${g.name} (${g.detail})` : g.name)).join(", ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                      <span className="num font-semibold text-[var(--danger)]">{formatPaise(p.totalPaise)}</span>
                      {can(user.role, "payment:create") ? (
                        <Link href={`/collections/new?memberId=${p.memberId}`} className="hidden text-xs font-semibold text-[var(--brand)] hover:underline sm:inline">
                          {t("newPayment")}
                        </Link>
                      ) : null}
                      {wa ? (
                        <a href={wa} target="_blank" rel="noopener noreferrer" title={t("remindWhatsApp")} aria-label={t("remindWhatsApp")} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#25D366] text-[#128C7E] hover:bg-[#e7f8ee] lg:h-auto lg:w-auto lg:rounded-lg lg:p-1.5">
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Desktop only: on phones these figures are already in the summary above */}
        <Card className="hidden min-w-0 lg:block">
          <CardHeader>
            <CardTitle>{t("outstandingDues")}</CardTitle>
            <Link href="/reports?report=dues" className={viewAllCls}>
              {t("viewAll")}
            </Link>
          </CardHeader>
          <CardBody className="space-y-3">
            <div className="flex items-center gap-3 rounded-lg bg-[var(--warning-soft)] p-3">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--warning)]" />
              <div className="min-w-0">
                <p className="num text-sm font-semibold text-[var(--warning)]">{formatPaise(dues.totalPaise)}</p>
                <p className="text-[11px] text-[var(--ink-muted)]">{dues.periods} {t("dues").toLowerCase()} · {memberCount} {t("active").toLowerCase()} {t("members").toLowerCase()}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-lg bg-[var(--surface)] p-3">
              <Users className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
              <div className="min-w-0">
                <p className="num text-sm font-semibold text-[var(--ink)]">{memberCount}</p>
                <p className="text-[11px] text-[var(--ink-muted)]">{t("members")}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-lg bg-[var(--surface)] p-3">
              <Wallet className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
              <div className="min-w-0">
                <p className="num text-sm font-semibold text-[var(--ink)]">{formatPaise(monthExpenses.totalPaise)}</p>
                <p className="text-[11px] text-[var(--ink-muted)]">{t("expensesThisMonth")} · {monthExpenses.count} {t("expenses").toLowerCase()}</p>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card className="order-9 lg:order-8">
        <CardHeader>
          <CardTitle>{t("collectionTrend")}</CardTitle>
        </CardHeader>
        <CardBody className="pt-3">
          <CollectionTrend data={trend} />
        </CardBody>
      </Card>

      <Card className="order-7 min-w-0 lg:order-9">
        <CardHeader>
          <CardTitle>{t("recentTransactions")}</CardTitle>
          <Link href="/transactions" className={cn("flex items-center gap-1", viewAllCls)}>
            {t("viewAll")} <ArrowRight className="h-3 w-3" />
          </Link>
        </CardHeader>
        {recent.length === 0 ? (
          <EmptyState
            title={t("noData")}
            description={t("receivePayment")}
            action={
              can(user.role, "payment:create") ? (
                <Link href="/collections/new" className="mt-2">
                  <Button size="sm" variant="secondary">{t("newPayment")}</Button>
                </Link>
              ) : null
            }
          />
        ) : (
          <>
          {/* Phones: a simple list instead of the wide table */}
          <ul className="divide-y divide-[var(--border-subtle)] lg:hidden">
            {recent.map((row) =>
              row.kind === "expense" ? (
                <li key={`e-${row.e.id}`}>
                  <Link href="/expenses" className="flex items-center gap-3 px-4 py-2.5 active:bg-[var(--surface)]">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">{row.e.payee}</p>
                      <p className="truncate text-[11px] text-[var(--ink-muted)]">
                        <span className="num">{row.e.expenseNo}</span> · {row.e.category.name} · <span className="num">{formatDate(row.e.date)}</span>
                      </p>
                    </div>
                    <span className="num shrink-0 text-sm font-semibold text-[var(--danger)]">−{formatPaise(row.e.amountPaise)}</span>
                  </Link>
                </li>
              ) : (
                <li key={row.p.id}>
                  <Link href={`/receipts/${row.p.id}`} className="flex items-center gap-3 px-4 py-2.5 active:bg-[var(--surface)]">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">{row.p.donorNameSnapshot}</p>
                      <p className="truncate text-[11px] text-[var(--ink-muted)]">
                        <span className="num">{row.p.receiptNo}</span> · <span className="num">{formatDate(row.p.paymentDate)}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className={cn("num text-sm font-semibold", row.p.status === "REVERSED" ? "text-[var(--ink-muted)] line-through" : "text-[var(--success)]")}>+{formatPaise(row.p.amountPaise)}</span>
                      {row.p.status === "REVERSED" ? <PaymentStatusBadge status={row.p.status} /> : null}
                    </div>
                  </Link>
                </li>
              ),
            )}
          </ul>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-start text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                  <th className="px-5 py-2 text-start font-medium">{t("receiptNo")}</th>
                  <th className="px-3 py-2 text-start font-medium">{t("receivedFrom")}</th>
                  <th className="px-3 py-2 text-start font-medium">{t("date")}</th>
                  <th className="px-3 py-2 text-end font-medium">{t("amount")}</th>
                  <th className="px-5 py-2 text-end font-medium">{t("status")}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((row) => row.kind === "expense" ? (
                  <tr key={`e-${row.e.id}`} className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--surface)]">
                    <td className="px-5 py-2.5">
                      <Link href="/expenses" className="num font-medium text-[var(--danger)] hover:underline">
                        {row.e.expenseNo}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="text-[var(--ink)]">{row.e.payee}</span>
                      <span className="ms-1 text-[11px] text-[var(--ink-muted)]">{row.e.category.name}</span>
                    </td>
                    <td className="num px-3 py-2.5 text-[var(--ink-muted)]">{formatDate(row.e.date)}</td>
                    <td className="num px-3 py-2.5 text-end font-medium text-[var(--danger)]">−{formatPaise(row.e.amountPaise)}</td>
                    <td className="px-5 py-2.5 text-end"><ExpenseStatusBadge status={row.e.approvalStatus} /></td>
                  </tr>
                ) : (() => { const p = row.p; return (
                  <tr key={p.id} className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--surface)]">
                    <td className="px-5 py-2.5">
                      <Link href={`/receipts/${p.id}`} className="num font-medium text-[var(--brand)] hover:underline">
                        {p.receiptNo}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="text-[var(--ink)]">{p.donorNameSnapshot}</span>
                      {p.donorMember ? (
                        <span className="ms-1 text-[11px] text-[var(--ink-muted)]">{p.donorMember.fullName !== p.donorNameSnapshot ? p.donorMember.fullName : ""}</span>
                      ) : null}
                    </td>
                    <td className="num px-3 py-2.5 text-[var(--ink-muted)]">{formatDate(p.paymentDate)}</td>
                    <td className="num px-3 py-2.5 text-end font-medium">{formatPaise(p.amountPaise)}</td>
                    <td className="px-5 py-2.5 text-end"><PaymentStatusBadge status={p.status} /></td>
                  </tr>
                ); })())}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Card>
      </div>
    </>
  );
}
