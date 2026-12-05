import Link from "next/link";
import { Download, FileText, ReceiptText } from "lucide-react";
import { getDictionary } from "@/i18n";
import { formatPaise } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { PAYMENT_MODE_LABELS } from "@/lib/constants";
import { EmptyState, PageHeader } from "@/components/ui";
import { PaymentStatusBadge } from "@/components/status-badges";
import { portalSummary, requirePortalMember } from "@/modules/portal/queries";

export const dynamic = "force-dynamic";

export default async function PortalReceiptsPage() {
  const { user, member } = await requirePortalMember();
  const { t } = await getDictionary();
  const summary = await portalSummary(member.id, user.masjidId!);
  const ok = summary.payments.filter((p) => p.status === "SUCCESS");
  const total = ok.reduce((s, p) => s + p.amountPaise, 0);
  const last = ok[0] ?? null;

  return (
    <div className="space-y-4">
      <PageHeader title={t("myReceipts")} description={member.memberNo} />

      {/* Summary hero (indigo, so it differs from the dashboard and dues) */}
      <section className="relative overflow-hidden rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#4338ca,#7c3aed)" }}>
        <div className="pointer-events-none absolute -end-6 -top-6 h-28 w-28 rounded-full bg-white/10" />
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20"><ReceiptText className="h-6 w-6" /></span>
          <div>
            <p className="text-sm text-white/85">{t("portalPaidLabel")}</p>
            <p className="num text-3xl font-bold leading-tight">{formatPaise(total)}</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-white/15 py-2">
            <p className="text-[12px] text-white/85">{t("receipts")}</p>
            <p className="num text-lg font-bold">{ok.length}</p>
          </div>
          <div className="rounded-xl bg-white/15 py-2">
            <p className="text-[12px] text-white/85">{t("date")}</p>
            <p className="num text-lg font-bold">{last ? formatDate(last.paymentDate) : "—"}</p>
          </div>
        </div>
      </section>

      {summary.payments.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)]">
          <EmptyState title={t("noData")} description={t("taxNote")} />
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {summary.payments.map((p) => {
            const good = p.status === "SUCCESS";
            const purpose = p.allocations.map((a) => a.collectionDefinition.name).filter((v, i, arr) => arr.indexOf(v) === i).join(", ");
            return (
              <li key={p.id} className="rounded-2xl border border-[var(--border-subtle)] border-s-4 bg-[var(--surface-raised)] p-3.5 shadow-sm" style={{ borderInlineStartColor: good ? "#10b981" : "#94a3b8" }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/receipts/${p.id}`} className="num text-[15px] font-bold text-[var(--brand)] hover:underline">{p.receiptNo}</Link>
                    {purpose && <p className="truncate text-sm font-medium text-[var(--ink)]">{purpose}</p>}
                    <p className="num text-[13px] text-[var(--ink-muted)]">{formatDate(p.paymentDate)} · {PAYMENT_MODE_LABELS[p.mode] ?? p.mode}</p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="num text-lg font-bold" style={{ color: good ? "#059669" : "#64748b" }}>{formatPaise(p.amountPaise)}</p>
                    <PaymentStatusBadge status={p.status} />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Link href={`/receipts/${p.id}`} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface)]">
                    <FileText className="h-4 w-4" /> {t("receipt")}
                  </Link>
                  <Link href={`/api/receipts/${p.id}/pdf`} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-white" style={{ background: "#4f46e5" }}>
                    <Download className="h-4 w-4" /> PDF
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
