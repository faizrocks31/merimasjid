import Link from "next/link";
import { CalendarClock, Wallet } from "lucide-react";
import { getDictionary } from "@/i18n";
import { formatPaise } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { EmptyState, PageHeader } from "@/components/ui";
import { PeriodStatusBadge } from "@/components/status-badges";
import { portalSummary, requirePortalMember } from "@/modules/portal/queries";

export const dynamic = "force-dynamic";

type Tab = "pending" | "paid" | "all";

export default async function PortalDuesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { user, member } = await requirePortalMember();
  const { t, locale } = await getDictionary();
  const summary = await portalSummary(member.id, user.masjidId!, locale);
  const sp = await searchParams;
  const tab: Tab = sp.tab === "paid" || sp.tab === "all" ? sp.tab : "pending";

  const rows = summary.periods.map((p) => {
    const allocated = p.allocations.reduce((s, a) => s + a.allocatedAmountPaise, 0);
    const outstanding = p.status === "WAIVED" ? 0 : Math.max(p.expectedAmountPaise - allocated, 0);
    return { p, allocated, outstanding };
  });
  const pendingRows = rows.filter((r) => r.outstanding > 0);
  const paidRows = rows.filter((r) => r.outstanding === 0);
  const shown = tab === "pending" ? pendingRows : tab === "paid" ? paidRows : rows;
  const paidTotal = rows.reduce((s, r) => s + r.allocated, 0);
  const paidPct = paidTotal + summary.outstandingPaise > 0 ? Math.round((paidTotal / (paidTotal + summary.outstandingPaise)) * 100) : 100;
  const today = new Date();
  const oldest = pendingRows[0];
  const nextDue = pendingRows.find((r) => r.p.dueDate >= today) ?? null;

  const tabs: { key: Tab; label: string; count: number; on: string }[] = [
    { key: "pending", label: t("portalPendingLabel"), count: pendingRows.length, on: "bg-red-600 text-white" },
    { key: "paid", label: t("portalPaidLabel"), count: paidRows.length, on: "bg-emerald-600 text-white" },
    { key: "all", label: t("allStatuses"), count: rows.length, on: "bg-[var(--brand)] text-white" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title={t("dues")} />

      {/* Balance hero: total pending with a paid/pending split bar */}
      <section className="rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#0f172a,#1e3a8a)" }}>
        <p className="text-sm text-white/80">{t("duesTotalPending")}</p>
        <p className="num text-3xl font-bold">{formatPaise(summary.outstandingPaise)}</p>
        <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-white/20" role="img" aria-label={t("duesPaidPct").replace("{n}", String(paidPct))}>
          <div className="h-full" style={{ width: `${paidPct}%`, background: "#6ee7b7" }} />
          <div className="h-full flex-1" style={{ background: "#f87171" }} />
        </div>
        <div className="mt-1.5 flex justify-between text-[13px]">
          <span className="font-semibold" style={{ color: "#a7f3d0" }}>● {t("portalPaidLabel")} {formatPaise(paidTotal)}</span>
          <span className="font-semibold">{t("duesPaidPct").replace("{n}", String(paidPct))}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            { l: t("duesMonthsLeft"), v: String(pendingRows.length), bg: "#fde68a", fg: "#78350f" },
            { l: t("duesOldest"), v: oldest ? formatDate(oldest.p.dueDate) : "—", bg: "#fecaca", fg: "#7f1d1d" },
            { l: t("duesNext"), v: nextDue ? formatDate(nextDue.p.dueDate) : "—", bg: "#bfdbfe", fg: "#1e3a8a" },
          ].map((x) => (
            <div key={x.l} className="rounded-xl px-1 py-2 shadow-sm" style={{ background: x.bg, color: x.fg }}>
              <p className="text-[12px] font-semibold">{x.l}</p>
              <p className="num text-sm font-bold">{x.v}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Filter tabs */}
      <nav className="flex gap-2 rounded-2xl bg-[var(--surface)] p-1" aria-label={t("dues")}>
        {tabs.map((x) => (
          <Link key={x.key} href={`/portal/dues?tab=${x.key}`} aria-current={tab === x.key ? "page" : undefined}
            className={cn("flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-colors",
              tab === x.key ? x.on + " shadow-sm" : "text-[var(--ink-muted)] hover:bg-white")}>
            {x.label}
            <span className={cn("num rounded-full px-1.5 text-xs", tab === x.key ? "bg-white/25" : "bg-white")}>{x.count}</span>
          </Link>
        ))}
      </nav>

      {/* Dues cards */}
      {shown.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)]">
          <EmptyState title={rows.length === 0 ? t("noPlan") : t("noData")} description={rows.length === 0 ? t("noData") : ""} />
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map(({ p, allocated, outstanding }) => {
            const pending = outstanding > 0;
            const pct = p.expectedAmountPaise > 0 ? Math.min(100, Math.round((allocated / p.expectedAmountPaise) * 100)) : 100;
            return (
              <li key={p.id} className={cn("rounded-2xl border border-[var(--border-subtle)] border-s-4 bg-[var(--surface-raised)] p-3.5 shadow-sm", pending ? "border-s-red-500" : "border-s-emerald-500")}>
                <div className="flex items-start gap-3">
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", pending ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700")}>
                    {pending ? <CalendarClock className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-[15px] font-bold leading-snug">{p.title}</p>
                      <PeriodStatusBadge status={p.status} />
                    </div>
                    {p.periodLabel ? (
                      <p className="num block text-sm font-semibold text-[var(--ink)]">{p.periodLabel}</p>
                    ) : (
                      <p className="num text-[13px] text-[var(--ink-muted)]">{formatDate(p.periodStart)} – {formatDate(p.periodEnd)}</p>
                    )}
                    <p className="num text-[13px] text-[var(--ink-muted)]">{t("dueDate")}: {formatDate(p.dueDate)}</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[var(--surface)] px-1 py-2">
                    <p className="text-[12px] text-[var(--ink-muted)]">{t("expected")}</p>
                    <p className="num text-sm font-bold">{formatPaise(p.expectedAmountPaise)}</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 px-1 py-2">
                    <p className="text-[12px] text-emerald-800">{t("portalPaidLabel")}</p>
                    <p className="num text-sm font-bold text-emerald-600">{formatPaise(allocated)}</p>
                  </div>
                  <div className={cn("rounded-xl px-1 py-2", pending ? "bg-red-50" : "bg-[var(--surface)]")}>
                    <p className={cn("text-[12px]", pending ? "text-red-800" : "text-[var(--ink-muted)]")}>{t("portalPendingLabel")}</p>
                    <p className={cn("num text-sm font-bold", pending ? "text-red-600" : "text-[var(--ink-muted)]")}>{formatPaise(outstanding)}</p>
                  </div>
                </div>

                {pending && allocated > 0 && (
                  <div className="mt-2.5">
                    <div className="h-2 overflow-hidden rounded-full bg-red-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="num mt-1 text-end text-[12px] text-[var(--ink-muted)]">{pct}%</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
