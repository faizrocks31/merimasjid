import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n";
import { prisma } from "@/lib/db";
import { formatPaise } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { Card, EmptyState, PageHeader, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { SelfApprovalToggle } from "./self-approval-toggle";
import { ExpenseDecision } from "./expense-decision";
import { ExpenseStatusBadge } from "@/components/status-badges";
import { ExpenseForm } from "./expense-form";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const STATUSES = ["ALL", "PENDING", "APPROVED", "REJECTED"] as const;
type StatusTab = (typeof STATUSES)[number];

/** "2026-12" for the current month in India. */
function currentMonthIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; status?: string; q?: string; page?: string }>;
}) {
  const user = await requireStaff();
  const { t, locale } = await getDictionary();
  const masjidId = user.masjidId!;
  const sp = await searchParams;

  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthIst();
  const status: StatusTab = STATUSES.includes(sp.status as StatusTab) ? (sp.status as StatusTab) : "ALL";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const monthStart = new Date(`${month}-01T00:00:00+05:30`);
  const monthEnd = new Date(`${shiftMonth(month, 1)}-01T00:00:00+05:30`);
  const inMonth = { date: { gte: monthStart, lt: monthEnd } };
  const payeeFilter = q ? { payee: { contains: q, mode: "insensitive" as const } } : {};
  const base = { masjidId, ...payeeFilter };

  // Pending expenses are listed in full and on top, so none waits unseen.
  // The "pending" tab shows every pending expense, whatever its month.
  const pendingWhere = status === "PENDING" ? { ...base, approvalStatus: "PENDING" } : { ...base, ...inMonth, approvalStatus: "PENDING" };
  const restWhere =
    status === "PENDING"
      ? null
      : { ...base, ...inMonth, approvalStatus: status === "ALL" ? { not: "PENDING" } : status };

  const include = { category: true, enteredByUser: { select: { name: true } } } as const;
  const [categories, masjid, pendingList, restCount, restList, monthGroups, pendingAllCount] = await Promise.all([
    prisma.expenseCategory.findMany({ where: { masjidId, active: true }, orderBy: { name: "asc" } }),
    prisma.masjid.findUnique({ where: { id: masjidId }, select: { allowSelfExpenseApproval: true } }),
    status === "ALL" || status === "PENDING"
      ? prisma.expense.findMany({ where: pendingWhere, orderBy: { date: "desc" }, take: 200, include })
      : Promise.resolve([]),
    restWhere ? prisma.expense.count({ where: restWhere }) : Promise.resolve(0),
    restWhere
      ? prisma.expense.findMany({ where: restWhere, orderBy: [{ date: "desc" }, { createdAt: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include })
      : Promise.resolve([]),
    prisma.expense.groupBy({ by: ["approvalStatus"], where: { ...base, ...inMonth }, _count: true, _sum: { amountPaise: true } }),
    prisma.expense.count({ where: { ...base, approvalStatus: "PENDING" } }),
  ]);

  const expenses = [...(page === 1 ? pendingList : []), ...restList];
  const totalPages = Math.max(1, Math.ceil(restCount / PAGE_SIZE));
  const byStatus = (s: string) => monthGroups.find((g) => g.approvalStatus === s);
  const monthCount = monthGroups.reduce((n, g) => n + g._count, 0);
  const approvedMonthPaise = byStatus("APPROVED")?._sum.amountPaise ?? 0;
  const pendingMonthPaise = byStatus("PENDING")?._sum.amountPaise ?? 0;
  const tabCount: Record<StatusTab, number> = {
    ALL: monthCount,
    PENDING: pendingAllCount,
    APPROVED: byStatus("APPROVED")?._count ?? 0,
    REJECTED: byStatus("REJECTED")?._count ?? 0,
  };
  const tabLabel: Record<StatusTab, string> = {
    ALL: t("allStatuses"),
    PENDING: t("pendingApproval"),
    APPROVED: t("approved"),
    REJECTED: t("rejected"),
  };
  const monthLabel = new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : locale === "ur" ? "ur-IN" : "en-IN", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`));
  const href = (over: Record<string, string | number | null>) => {
    const params = new URLSearchParams();
    const merged: Record<string, string | number | null> = { month, status: status === "ALL" ? null : status, q: q || null, page: null, ...over };
    for (const [k, v] of Object.entries(merged)) if (v !== null && v !== "") params.set(k, String(v));
    const s = params.toString();
    return s ? `/expenses?${s}` : "/expenses";
  };
  const nextDisabled = shiftMonth(month, 1) > currentMonthIst();
  const modeLabel: Record<string, string> = { CASH: t("cash"), UPI: t("upi"), BANK_TRANSFER: t("bankTransfer"), OTHER: t("other") };
  const canApprove = can(user.role, "expense:approve");
  const decision = (id: string) => (
    <ExpenseDecision expenseId={id} approveLabel={t("approveAction")} rejectLabel={t("rejectAction")} rejectConfirm={t("rejectConfirm")} />
  );


  const labels: Record<string, string> = {
    expenses: t("expenses"),
    categoryId: t("category"),
    date: t("date"),
    payee: t("payee"),
    amount: t("amount"),
    mode: t("mode"),
    referenceNo: t("reference"),
    description: t("notes"),
    save: t("save"),
    loading: t("loading"),
    cash: t("cash"),
    upi: t("upi"),
    bankTransfer: t("bankTransfer"),
    other: t("other"),
    optional: t("optional"),
  };

  const navBtn = "inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink)] hover:border-[var(--brand)]";

  return (
    <>
      <PageHeader title={t("expenses")} description={`${monthLabel} · ${t("approved")}: ${formatPaise(approvedMonthPaise)}`} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <div className="border-b border-[var(--border-subtle)] px-5 py-4">
              <h2 className="text-sm font-semibold">{t("expenses")}</h2>
            </div>
            <div className="p-5">
              {can(user.role, "expense:create") ? (
                <ExpenseForm labels={labels} categories={categories.map((c) => ({ id: c.id, name: c.name }))} />
              ) : (
                <p className="text-xs text-[var(--ink-muted)]">{t("forbidden")}</p>
              )}
            </div>
          </Card>
          {can(user.role, "settings:write") ? (
            <Card>
              <div className="p-4">
                <SelfApprovalToggle
                  allowed={masjid?.allowSelfExpenseApproval ?? false}
                  labels={{ title: t("selfApprovalTitle"), hint: t("selfApprovalHint"), on: t("selfApprovalOn"), off: t("selfApprovalOff") }}
                />
              </div>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 lg:col-span-2">
          <Card>
            {/* Month picker + month summary */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-3 sm:px-5">
              <Link href={href({ month: shiftMonth(month, -1) })} className={navBtn} aria-label={t("prevMonth")}>
                <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
              </Link>
              <div className="min-w-0 text-center">
                <p className="text-base font-bold text-[var(--ink)]">{monthLabel}</p>
                <p className="num text-[11px] text-[var(--ink-muted)]">
                  {t("monthTotal")} ({t("approved")}): {formatPaise(approvedMonthPaise)}
                  {pendingMonthPaise > 0 ? ` · ${t("pendingApproval")}: ${formatPaise(pendingMonthPaise)}` : ""} · {monthCount} {t("entries")}
                </p>
              </div>
              {nextDisabled ? (
                <span className={cn(navBtn, "pointer-events-none opacity-40")} aria-hidden="true"><ChevronRight className="h-4 w-4 rtl:rotate-180" /></span>
              ) : (
                <Link href={href({ month: shiftMonth(month, 1) })} className={navBtn} aria-label={t("nextMonth")}>
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
              )}
            </div>

            {/* Status tabs */}
            <div className="flex gap-1.5 overflow-x-auto border-b border-[var(--border-subtle)] px-3 py-2.5 sm:px-5">
              {STATUSES.map((s) => (
                <Link
                  key={s}
                  href={href({ status: s === "ALL" ? null : s })}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold",
                    status === s ? "border-[var(--brand)] bg-[var(--brand)] text-white" : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink)]",
                  )}
                >
                  {tabLabel[s]}
                  <span className={cn("num rounded-full px-1.5 text-[10px]", status === s ? "bg-white/20" : s === "PENDING" && tabCount.PENDING > 0 ? "bg-[var(--warning-soft)] text-[var(--warning)]" : "bg-[var(--surface)]")}>
                    {tabCount[s]}
                  </span>
                </Link>
              ))}
            </div>

            {/* Payee search */}
            <form action="/expenses" className="flex gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5 sm:px-5">
              <input type="hidden" name="month" value={month} />
              {status !== "ALL" ? <input type="hidden" name="status" value={status} /> : null}
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <Input name="q" defaultValue={q} placeholder={t("searchPayee")} className="ps-9" aria-label={t("searchPayee")} />
              </div>
              <button type="submit" className="min-h-11 rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-white">{t("search")}</button>
            </form>

            {expenses.length === 0 ? (
              <EmptyState title={t("noData")} description={`${monthLabel} · ${tabLabel[status]}`} />
            ) : (
              <>
              {/* Phone: one card per expense instead of a wide table */}
              <ul className="sm:hidden">
                {expenses.map((e) => (
                  <li key={e.id} className={cn("border-b border-[var(--border-subtle)] px-4 py-3 last:border-0", e.approvalStatus === "PENDING" && "bg-[var(--warning-soft)]/40")}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{e.payee}</p>
                        <p className="truncate text-xs text-[var(--ink-muted)]">{e.category.name}</p>
                      </div>
                      <p className="num shrink-0 text-sm font-semibold">{formatPaise(e.amountPaise)}</p>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      <span className="num">{formatDate(e.date)}</span> · {modeLabel[e.mode] ?? e.mode}
                      {e.referenceNo ? ` · ${e.referenceNo}` : ""}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">{e.expenseNo} · {e.enteredByUser.name}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                      <ExpenseStatusBadge status={e.approvalStatus} />
                      {e.approvalStatus === "PENDING" && canApprove ? decision(e.id) : null}
                    </div>
                  </li>
                ))}
              </ul>

              {/* Tablet/desktop: table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                      <th className="px-4 py-2 text-start font-medium">{t("date")}</th>
                      <th className="px-3 py-2 text-start font-medium">{t("category")}</th>
                      <th className="px-3 py-2 text-start font-medium">{t("payee")}</th>
                      <th className="px-3 py-2 text-end font-medium">{t("amount")}</th>
                      <th className="px-4 py-2 text-end font-medium">{t("status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenses.map((e) => (
                      <tr key={e.id} className={cn("border-b border-[var(--border-subtle)] last:border-0", e.approvalStatus === "PENDING" && "bg-[var(--warning-soft)]/40")}>
                        <td className="num px-4 py-2.5 text-[var(--ink-muted)]">{formatDate(e.date)}</td>
                        <td className="px-3 py-2.5">
                          <p>{e.category.name}</p>
                          <p className="text-[11px] text-[var(--ink-muted)]">{modeLabel[e.mode] ?? e.mode}{e.referenceNo ? ` · ${e.referenceNo}` : ""}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <p>{e.payee}</p>
                          <p className="text-[11px] text-[var(--ink-muted)]">{e.expenseNo} · {e.enteredByUser.name}</p>
                        </td>
                        <td className="num px-3 py-2.5 text-end font-medium">{formatPaise(e.amountPaise)}</td>
                        <td className="px-4 py-2.5 text-end">
                          <div className="flex flex-col items-end gap-1.5">
                            <ExpenseStatusBadge status={e.approvalStatus} />
                            {e.approvalStatus === "PENDING" && canApprove ? decision(e.id) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}

            {totalPages > 1 ? (
              <nav aria-label="Pagination" className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-3 sm:px-5">
                {page > 1 ? (
                  <Link href={href({ page: page - 1 === 1 ? null : page - 1 })} className={cn(navBtn, "w-auto gap-1 px-3 text-sm")}>
                    <ChevronLeft className="h-4 w-4 rtl:rotate-180" /> {t("pagePrevious")}
                  </Link>
                ) : <span />}
                <span className="num text-sm font-semibold text-[var(--ink)]">{page} / {totalPages}</span>
                {page < totalPages ? (
                  <Link href={href({ page: page + 1 })} className={cn(navBtn, "w-auto gap-1 px-3 text-sm")}>
                    {t("pageNext")} <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                  </Link>
                ) : <span />}
              </nav>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
