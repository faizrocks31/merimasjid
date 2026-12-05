"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Search, Users, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, EmptyState, PageHeader, Field } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { ResetPasswordButton, type ResetLabels } from "@/components/reset-password-button";
import type { SendLabels } from "@/components/login-share-card";

export type MemberOption = {
  id: string;
  memberNo: string;
  fullName: string;
  phone: string | null;
  fatherName: string | null;
  status: string;
  joinDate: string;
  outstanding: number;
  password: "none" | "locked" | "notChanged" | "changed";
  canReset: boolean;
};

export type PasswordLabels = {
  column: string;
  notChanged: string;
  locked: string;
  changed: string;
  none: string;
  reset: ResetLabels;
  send: SendLabels;
};

export interface MembersPageClientProps {
  labels: {
    members: string;
    newMember: string;
    searchMember: string;
    status: string;
    viewAll: string;
    noResults: string;
    searchMembers: string;
    memberNo: string;
    name: string;
    phone: string;
    date: string;
    dues: string;
    active: string;
    inactive: string;
    show: string;
    perPage: string;
    back: string;
    pagePrevious: string;
    pageNext: string;
    pageShowing: string;
  };
  initialMembers: MemberOption[];
  total: number;
  canWrite: boolean;
  canReset: boolean;
  passwordLabels: PasswordLabels;
  initialSearchQuery?: string;
  initialStatusFilter?: string;
  initialPage?: number;
  initialPageSize?: number;
  totalPages?: number;
  isSearching?: boolean;
}

// Simple type-ahead search input (filters client-side on all members)
function MemberSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (query: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
      <input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(
          "w-full rounded-lg border border-[var(--border-subtle)] bg-white ps-10 pe-12 py-2.5 text-base text-[var(--ink)] placeholder:text-[#9aa69f] focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)] h-11",
        )}
        autoComplete="off"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute end-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--danger)]"
          aria-label="Clear search"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function MembersPageClient({
  labels,
  initialMembers,
  total,
  canWrite,
  canReset,
  passwordLabels,
  initialSearchQuery = "",
  initialStatusFilter = "",
  initialPage = 1,
  initialPageSize = 10,
  totalPages = 1,
  isSearching = false
}: MembersPageClientProps) {
  const [searchQuery, setSearchQueryState] = useState(initialSearchQuery);
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [page, setPageState] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialPageSize);

  // Everything is filtered on the client, so paging only updates the URL
  // (for refresh / back) instead of re-loading the page from the server.
  function syncUrl(next: { page?: number; size?: number; status?: string }) {
    try {
      const params = new URLSearchParams(window.location.search);
      const set = (k: string, v: string | number | undefined, dflt: string | number) => {
        if (v === undefined) return;
        if (v === dflt || v === "") params.delete(k);
        else params.set(k, String(v));
      };
      set("page", next.page, 1);
      set("size", next.size, 10);
      set("status", next.status, "");
      const qs = params.toString();
      window.history.replaceState(null, "", qs ? `/members?${qs}` : "/members");
    } catch {
      /* URL sync is a convenience only */
    }
  }

  function goToPage(next: number) {
    setPageState(next);
    syncUrl({ page: next });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Any change to what is listed starts again from page 1.
  function setSearchQuery(q: string) {
    setSearchQueryState(q);
    setPageState(1);
    syncUrl({ page: 1 });
  }
  function handleStatusChange(status: string) {
    setStatusFilter(status);
    setPageState(1);
    syncUrl({ page: 1, status });
  }
  function handlePageSizeChange(size: string) {
    const n = Number(size);
    setPageSize(n);
    setPageState(1);
    syncUrl({ page: 1, size: n });
  }

  // Client-side filtering: search by name, memberNo, phone + status filter
  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialMembers.filter((m) => {
      const matchesSearch = !q ||
        m.fullName.toLowerCase().includes(q) ||
        m.memberNo.toLowerCase().includes(q) ||
        (m.phone?.toLowerCase().includes(q) ?? false);
      const matchesStatus = !statusFilter || m.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [initialMembers, searchQuery, statusFilter]);

  const totalFilteredPages = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
  // A page number from the URL can be past the end after filtering.
  const currentPage = Math.min(page, totalFilteredPages);

  // Client-side pagination
  const paginatedMembers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredMembers.slice(start, start + pageSize);
  }, [filteredMembers, currentPage, pageSize]);


  return (
    <>
      <PageHeader
        title={labels.members}
        description={`${total} ${labels.members.toLowerCase()}`}
        actions={
          canWrite ? (
            <Link href="/members/new">
              <Button size="sm">
                <Plus className="h-4 w-4" /> {labels.newMember}
              </Button>
            </Link>
          ) : null
        }
      />

      <Card className="mb-4">
        <div className="grid gap-2 p-3 sm:flex sm:flex-wrap sm:items-end">
          <div className="relative min-w-0 sm:min-w-56 sm:flex-1">
            <MemberSearch
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={labels.searchMember}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => handleStatusChange(e.target.value)}
            aria-label={labels.status}
            className="h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-base sm:h-10 sm:w-auto sm:text-sm"
          >
            <option value="">{labels.status}: {labels.viewAll}</option>
            <option value="ACTIVE">{labels.active}</option>
            <option value="INACTIVE">{labels.inactive}</option>
          </select>
        </div>
      </Card>

      <Card>
        {paginatedMembers.length === 0 ? (
          <EmptyState
            title={labels.noResults}
            description={searchQuery ? labels.searchMembers : labels.newMember}
            action={
              canWrite && !searchQuery ? (
                <Link href="/members/new" className="mt-2">
                  <Button size="sm" variant="secondary"><Users className="h-4 w-4" /> {labels.newMember}</Button>
                </Link>
              ) : null
            }
          />
        ) : (
          <>
          {/* Phones: one card per member, with the password actions inside */}
          <ul className="divide-y divide-[var(--border-subtle)] md:hidden">
            {paginatedMembers.map((m) => (
              <li key={m.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/members/${m.id}`} className="block text-base font-semibold text-[var(--ink)] [overflow-wrap:anywhere] hover:text-[var(--brand)]">
                      {m.fullName}
                    </Link>
                    <p className="num text-xs text-[var(--ink-muted)]">
                      {m.memberNo}
                      {m.fatherName ? <span className="[overflow-wrap:anywhere]"> · s/o {m.fatherName}</span> : null}
                    </p>
                  </div>
                  <Badge tone={m.status === "ACTIVE" ? "success" : "neutral"}>{m.status === "ACTIVE" ? labels.active : m.status === "INACTIVE" ? labels.inactive : m.status}</Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-[var(--surface)] px-3 py-2">
                    <p className="text-[11px] text-[var(--ink-muted)]">{labels.phone}</p>
                    {m.phone ? (
                      <a href={`tel:${m.phone}`} className="num flex min-h-[28px] items-center font-medium text-[var(--brand)]">{m.phone}</a>
                    ) : (
                      <p className="num font-medium text-[var(--ink-muted)]">—</p>
                    )}
                  </div>
                  <div className="rounded-lg bg-[var(--surface)] px-3 py-2">
                    <p className="text-[11px] text-[var(--ink-muted)]">{labels.dues}</p>
                    <p className={cn("num min-h-[28px] pt-0.5 font-semibold", m.outstanding > 0 ? "text-[var(--warning)]" : "text-[var(--ink-muted)]")}>
                      {m.outstanding > 0 ? formatPaise(m.outstanding) : "—"}
                    </p>
                  </div>
                </div>

                {m.password !== "none" || (canReset && m.canReset) ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <span className="text-xs text-[var(--ink-muted)]">{passwordLabels.column}</span>
                    {m.password !== "none" ? (
                      <Badge tone={m.password === "locked" ? "danger" : m.password === "notChanged" ? "warning" : "success"}>
                        {passwordLabels[m.password]}
                      </Badge>
                    ) : null}
                    {canReset && m.canReset ? (
                      <div className="ms-auto">
                        <ResetPasswordButton
                          target={{ kind: "member", memberId: m.id }}
                          name={m.fullName}
                          labels={passwordLabels.reset}
                          sendLabels={passwordLabels.send}
                          className="items-start"
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                  <th className="px-4 py-2 text-start font-medium">{labels.memberNo}</th>
                  <th className="px-3 py-2 text-start font-medium">{labels.name}</th>
                  <th className="px-3 py-2 text-start font-medium">{labels.phone}</th>
                  <th className="hidden px-3 py-2 text-start font-medium sm:table-cell">{labels.date}</th>
                  <th className="px-3 py-2 text-end font-medium">{labels.dues}</th>
                  <th className="px-3 py-2 text-start font-medium">{passwordLabels.column}</th>
                  <th className="px-4 py-2 text-end font-medium">{labels.status}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedMembers.map((m) => (
                  <tr key={m.id} className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--surface)]">
                    <td className="num px-4 py-2.5 text-[var(--ink-muted)]">{m.memberNo}</td>
                    <td className="px-3 py-2.5">
                      <Link href={`/members/${m.id}`} className="font-medium text-[var(--ink)] hover:text-[var(--brand)] hover:underline">
                        {m.fullName}
                      </Link>
                      {m.fatherName ? <p className="text-[11px] text-[var(--ink-muted)]">s/o {m.fatherName}</p> : null}
                    </td>
                    <td className="num px-3 py-2.5 text-[var(--ink-muted)]">{m.phone ?? "—"}</td>
                    <td className="num hidden px-3 py-2.5 text-[var(--ink-muted)] sm:table-cell">{formatDate(m.joinDate)}</td>
                    <td className="num px-3 py-2.5 text-end">
                      {m.outstanding > 0 ? (
                        <span className="font-medium text-[var(--warning)]">{formatPaise(m.outstanding)}</span>
                      ) : (
                        <span className="text-[var(--ink-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.password === "none" ? (
                          <span className="text-[var(--ink-muted)]">—</span>
                        ) : (
                          <Badge tone={m.password === "locked" ? "danger" : m.password === "notChanged" ? "warning" : "success"}>
                            {passwordLabels[m.password]}
                          </Badge>
                        )}
                        {canReset && m.canReset ? (
                          <ResetPasswordButton
                            target={{ kind: "member", memberId: m.id }}
                            name={m.fullName}
                            labels={passwordLabels.reset}
                            sendLabels={passwordLabels.send}
                            className="items-start"
                          />
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-end"><Badge tone={m.status === "ACTIVE" ? "success" : "neutral"}>{m.status === "ACTIVE" ? labels.active : m.status === "INACTIVE" ? labels.inactive : m.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Card>

      {filteredMembers.length > 0 ? (
        <Pagination
          page={currentPage}
          totalPages={totalFilteredPages}
          totalItems={filteredMembers.length}
          pageSize={pageSize}
          onPage={goToPage}
          onPageSize={handlePageSizeChange}
          labels={labels}
        />
      ) : null}
    </>
  );
}
/** Page numbers to show: first, last, and two around the current page. */
function pageList(page: number, total: number): (number | "…")[] {
  const keep = new Set([1, total, page - 1, page, page + 1]);
  const out: (number | "…")[] = [];
  for (let p = 1; p <= total; p++) {
    if (keep.has(p)) out.push(p);
    else if (out[out.length - 1] !== "…") out.push("…");
  }
  return out;
}

function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPage,
  onPageSize,
  labels,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: string) => void;
  labels: MembersPageClientProps["labels"];
}) {
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalItems);
  const showing = labels.pageShowing
    .replace("{from}", String(from))
    .replace("{to}", String(to))
    .replace("{total}", String(totalItems));
  const btn =
    "inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--brand)] hover:bg-[var(--brand-soft)] disabled:pointer-events-none disabled:opacity-40";

  return (
    <nav aria-label="Pagination" className="mt-4 space-y-3 sm:flex sm:items-center sm:justify-between sm:space-y-0">
      <p className="num text-center text-sm text-[var(--ink-muted)] sm:text-start">{showing}</p>

      <div className="flex items-center justify-center gap-1.5">
        <button type="button" className={btn} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label={labels.pagePrevious}>
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline">{labels.pagePrevious}</span>
        </button>

        {/* Phones: compact "2 / 7"; wider screens: page numbers */}
        <span className="num min-w-16 text-center text-sm font-semibold text-[var(--ink)] sm:hidden">
          {page} / {totalPages}
        </span>
        <div className="hidden items-center gap-1.5 sm:flex">
          {pageList(page, totalPages).map((p, i) =>
            p === "…" ? (
              <span key={`gap-${i}`} className="px-1 text-[var(--ink-muted)]">…</span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPage(p)}
                aria-current={p === page ? "page" : undefined}
                className={cn(btn, "num", p === page && "border-[var(--brand)] bg-[var(--brand)] text-white hover:bg-[var(--brand)]")}
              >
                {p}
              </button>
            ),
          )}
        </div>

        <button type="button" className={btn} onClick={() => onPage(page + 1)} disabled={page >= totalPages} aria-label={labels.pageNext}>
          <span className="hidden sm:inline">{labels.pageNext}</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center justify-center gap-2 text-sm text-[var(--ink-muted)] sm:justify-end">
        <label htmlFor="members-per-page">{labels.show}:</label>
        <select
          id="members-per-page"
          value={String(pageSize)}
          onChange={(e) => onPageSize(e.target.value)}
          className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 text-sm text-[var(--ink)]"
        >
          {[10, 25, 50, 100].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <span>{labels.perPage}</span>
      </div>
    </nav>
  );
}
