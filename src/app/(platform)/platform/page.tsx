import Link from "next/link";
import { redirect } from "next/navigation";
import { PlusCircle, Search, UserPlus, ChevronRight } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { getPlatformDictionary, pickStrings, MASJID_ACTION_KEYS } from "@/i18n/platform";
import { Card, PageHeader, StatCard, EmptyState, Button, Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MasjidActions } from "./platform-masjid-actions";
import { planSummary, statusLabel, statusTone } from "./masjid-summary";

export const dynamic = "force-dynamic";

const FILTERS = ["all", "active", "frozen", "suspended", "noadmin", "deleted"] as const;
type Filter = (typeof FILTERS)[number];

/** An active admin of the masjid itself; the platform owner's own membership does not count. */
const ACTIVE_ADMIN = { role: "ADMIN", status: "ACTIVE" } satisfies Prisma.MasjidUserWhereInput;

export default async function PlatformDashboard({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; f?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== ROLES.SUPER_ADMIN || !user.isPlatformAdmin) redirect("/dashboard");

  const { t } = await getPlatformDictionary();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const filter: Filter = (FILTERS as readonly string[]).includes(params.f ?? "") ? (params.f as Filter) : "all";

  const notDeleted: Prisma.MasjidWhereInput = { deletedAt: null };
  const where: Prisma.MasjidWhereInput = {
    AND: [
      filter === "deleted" ? { deletedAt: { not: null } } : notDeleted,
      filter === "active" ? { status: "ACTIVE" } : {},
      filter === "suspended" ? { status: "SUSPENDED" } : {},
      filter === "frozen" ? { status: "FROZEN" } : {},
      filter === "noadmin" ? { users: { none: ACTIVE_ADMIN } } : {},
      q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { receiptPrefix: { contains: q.toUpperCase() } },
              { slug: { contains: q.toLowerCase() } },
              { phone: { contains: q.replace(/\D/g, "") || q } },
              { address: { contains: q, mode: "insensitive" } },
            ],
          }
        : {},
    ],
  };

  const [masjids, total, active, suspended, noAdmin] = await Promise.all([
    prisma.masjid.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: {
            members: true,
            payments: true,
            users: { where: { role: { not: ROLES.SUPER_ADMIN } } },
          },
        },
        users: { where: ACTIVE_ADMIN, select: { id: true }, take: 1 },
      },
    }),
    prisma.masjid.count({ where: notDeleted }),
    prisma.masjid.count({ where: { ...notDeleted, status: "ACTIVE" } }),
    prisma.masjid.count({ where: { ...notDeleted, status: "SUSPENDED" } }),
    prisma.masjid.count({ where: { ...notDeleted, users: { none: ACTIVE_ADMIN } } }),
  ]);

  const plans = await Promise.all(masjids.map((m) => planSummary(t, m.id)));
  const actionLabels = pickStrings(t, MASJID_ACTION_KEYS);

  const rows = masjids.map((m, i) => ({
    id: m.id,
    name: m.name,
    address: m.address,
    prefix: m.receiptPrefix,
    status: m.status,
    members: m._count.members,
    staff: m._count.users,
    payments: m._count.payments,
    hasAdmin: m.users.length > 0,
    plan: plans[i],
  }));

  const filterLabel: Record<Filter, string> = {
    all: t("filterAll"),
    active: t("filterActive"),
    suspended: t("filterSuspended"),
    frozen: t("filterFrozen"),
    noadmin: t("filterNoAdmin"),
    deleted: t("filterDeleted"),
  };
  const href = (f: Filter) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (f !== "all") sp.set("f", f);
    const s = sp.toString();
    return s ? `/platform?${s}` : "/platform";
  };

  return (
    <>
      <PageHeader
        title={t("masjidsTitle")}
        description={t("masjidsDesc")}
        actions={
          <Link href="/platform/masjids/new" className="hidden lg:block">
            <Button size="sm">
              <PlusCircle className="h-4 w-4" /> {t("addMasjid")}
            </Button>
          </Link>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("statTotal")} value={String(total)} tone="brand" />
        <StatCard label={t("statActive")} value={String(active)} tone="success" />
        <StatCard label={t("statSuspended")} value={String(suspended)} tone="warning" />
        <StatCard label={t("statNoAdmin")} value={String(noAdmin)} tone={noAdmin > 0 ? "danger" : "neutral"} />
      </div>

      <form action="/platform" method="get" className="mb-3 flex gap-2">
        {filter !== "all" ? <input type="hidden" name="f" value={filter} /> : null}
        <label className="relative flex-1">
          <span className="sr-only">{t("search")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" aria-hidden="true" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={t("searchPlaceholder")}
            className="h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white ps-9 pe-3 text-base focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
          />
        </label>
        <Button type="submit" variant="secondary" className="shrink-0">
          {t("search")}
        </Button>
      </form>

      <nav aria-label={t("colStatus")} className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={href(f)}
            aria-current={f === filter ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-full border px-3.5 py-1.5 text-sm",
              f === filter
                ? "border-[var(--brand)] bg-[var(--brand)] font-medium text-white"
                : "border-[var(--border-subtle)] bg-white text-[var(--ink)]",
            )}
          >
            {filterLabel[f]}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card>
          {total === 0 && filter === "all" && !q ? (
            <EmptyState
              title={t("noMasjids")}
              description={t("noMasjidsDesc")}
              action={
                <Link href="/platform/masjids/new">
                  <Button>{t("addMasjid")}</Button>
                </Link>
              }
            />
          ) : (
            <EmptyState
              title={t("noResults")}
              action={
                <Link href="/platform" className="text-sm text-[var(--brand)] underline">
                  {t("clearFilters")}
                </Link>
              }
            />
          )}
        </Card>
      ) : (
        <>
          {/* Phones: one card per masjid */}
          <ul className="space-y-3 lg:hidden">
            {rows.map((r) => (
              <li key={r.id}>
                <Card className="p-4">
                  <Link href={`/platform/masjids/${r.id}`} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-[var(--ink)]">{r.name}</p>
                      <p className="truncate text-xs text-[var(--ink-muted)]">
                        <span className="font-mono">{r.prefix}</span> · {r.address ?? t("noAddress")}
                      </p>
                    </div>
                    <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
                  </Link>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone={statusTone(r.status)}>{statusLabel(t, r.status)}</Badge>
                    <Badge tone={r.plan.tone}>
                      {r.plan.badge}
                    </Badge>
                    {!r.hasAdmin && r.status !== "DELETED" ? <Badge tone="danger">{t("adminPending")}</Badge> : null}
                  </div>
                  <p className="mt-2 text-xs text-[var(--ink-muted)]">
                    {r.members} {t("members")} · {r.staff} {t("staff")} · {r.payments} {t("payments")}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!r.hasAdmin && r.status !== "DELETED" ? <CreateAdminLink id={r.id} label={t("createAdmin")} /> : null}
                    <MasjidActions
                      masjidId={r.id}
                      name={r.name}
                      status={r.status}
                      labels={actionLabels}
                    />
                  </div>
                </Card>
              </li>
            ))}
          </ul>

          {/* Large screens: a table */}
          <Card className="hidden overflow-hidden lg:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                  <th className="px-5 py-3 text-start font-medium">{t("colMasjid")}</th>
                  <th className="px-3 py-3 text-start font-medium">{t("colStatus")}</th>
                  <th className="px-3 py-3 text-start font-medium">{t("colPlan")}</th>
                  <th className="px-3 py-3 text-end font-medium">{t("colMembers")}</th>
                  <th className="px-3 py-3 text-end font-medium">{t("colStaff")}</th>
                  <th className="px-3 py-3 text-end font-medium">{t("colPayments")}</th>
                  <th className="px-5 py-3 text-end font-medium">{t("colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--border-subtle)] align-top last:border-0 hover:bg-[var(--surface)]">
                    <td className="px-5 py-3">
                      <Link href={`/platform/masjids/${r.id}`} className="font-medium text-[var(--ink)] hover:text-[var(--brand)] hover:underline">
                        {r.name}
                      </Link>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        <span className="font-mono">{r.prefix}</span> · {r.address ?? t("noAddress")}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <Badge tone={statusTone(r.status)}>{statusLabel(t, r.status)}</Badge>
                        {!r.hasAdmin && r.status !== "DELETED" ? <Badge tone="danger">{t("adminPending")}</Badge> : null}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={r.plan.tone}>
                        {r.plan.badge}
                      </Badge>
                    </td>
                    <td className="num px-3 py-3 text-end">{r.members}</td>
                    <td className="num px-3 py-3 text-end">{r.staff}</td>
                    <td className="num px-3 py-3 text-end">{r.payments}</td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {!r.hasAdmin && r.status !== "DELETED" ? <CreateAdminLink id={r.id} label={t("createAdmin")} /> : null}
                        <MasjidActions
                          masjidId={r.id}
                          name={r.name}
                          status={r.status}
                          labels={actionLabels}
                          className="justify-end"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}

function CreateAdminLink({ id, label }: { id: string; label: string }) {
  return (
    <Link
      href={`/platform/masjids/new/step2?masjidId=${id}`}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3 text-sm font-medium text-white hover:bg-[var(--brand-deep)]"
    >
      <UserPlus className="h-4 w-4" aria-hidden="true" />
      {label}
    </Link>
  );
}
