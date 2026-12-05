"use client";

import { useState, useMemo, useTransition, useEffect } from "react";
import { Search, Filter, RefreshCw, X, User } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
  Badge,
  Button,
  Input,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";
import { COLLECTION_FREQUENCY } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import type { MemberDuesResult } from "@/modules/collections/member-dues";

/** A native select: easy to tap and reliable on every phone. */
function NativeField({ label, children, className, ...props }: { label: string } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1 block text-sm font-medium text-[var(--ink-primary)]">{label}</span>
      <select
        className="h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-base text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
        {...props}
      >
        {children}
      </select>
    </label>
  );
}

type CollectionDefinition = {
  id: string;
  name: string;
  description?: string | null;
  frequency: string | null;
  amountType: string | null;
  defaultAmountPaise: number | null;
  donorEligibility: string | null;
  memberAssignment: string | null;
  dueGeneration: string | null;
  settlementPolicy: string | null;
  baseCategory?: { name: string; code: string } | null;
  subcategory?: { name: string; code: string } | null;
};

interface DueStatusOverviewClientProps {
  labels: Record<string, string>;
  masjidId: string;
  collectionDefinitions: CollectionDefinition[];
  availableYears: number[];
}

interface PeriodSummary {
  periodKey: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  frequency: string;
  collectionEventId: string | null;
  collectionEventName: string | null;
  eventDate: string | null;
  generatedMemberCount: number;
  totalExpectedAmountPaise: number;
  totalPaidAmountPaise: number;
  totalOutstandingPaise: number;
}

interface PeriodMemberDetail {
  memberId: string;
  memberName: string;
  memberNo: string;
  memberStatus: string;
  periodId: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  expectedAmountPaise: number;
  paidAmountPaise: number;
  outstandingAmountPaise: number;
  status: "PAID" | "PENDING" | "PARTIAL";
  periodLabel: string;
}

export function DueStatusOverviewClient({
  labels,
  masjidId,
  collectionDefinitions,
  availableYears,
}: DueStatusOverviewClientProps) {
  const [selectedCollectionId, setSelectedCollectionId] = useState("");
  // Default to the current year if it has dues, otherwise the latest year that does
  const [selectedYear, setSelectedYear] = useState(() => {
    const current = new Date().getFullYear();
    return (availableYears.includes(current) ? current : availableYears[0] ?? current).toString();
  });
  const [selectedFrequency, setSelectedFrequency] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [memberStatusFilter, setMemberStatusFilter] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [periods, setPeriods] = useState<PeriodSummary[]>([]);
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string | null>(null);
  const [periodMembers, setPeriodMembers] = useState<PeriodMemberDetail[]>([]);
  const [showPeriodDetail, setShowPeriodDetail] = useState(false);
  const [, startTransition] = useTransition();

  // The search box updates at once; requests wait until typing pauses.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(id);
  }, [searchTerm]);

  // Typing a member's name lists every due of that member, in any collection.
  const [memberData, setMemberData] = useState<{ key: string; members: MemberDuesResult[] }>({ key: "", members: [] });
  const searching = debouncedSearch.length >= 2;
  const memberKey = `${debouncedSearch}|${memberStatusFilter}`;
  const memberLoading = searching && memberData.key !== memberKey;
  const memberResults = searching && memberData.key === memberKey ? memberData.members : [];
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    fetch(
      `/api/collections/due-status/member?search=${encodeURIComponent(debouncedSearch)}` +
        (memberStatusFilter ? `&memberStatus=${memberStatusFilter}` : ""),
      { signal: controller.signal },
    )
      .then((r) => (r.ok ? r.json() : { members: [] }))
      .then((d) => setMemberData({ key: memberKey, members: d.members ?? [] }))
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedSearch, memberStatusFilter, searching, memberKey]);

  const selectedCollection = collectionDefinitions.find((c) => c.id === selectedCollectionId);

  const frequencyLabels: Record<string, string> = {
    WEEKLY: labels.weekly ?? "Weekly",
    MONTHLY: labels.monthly ?? "Monthly",
    QUARTERLY: labels.quarterly ?? "Quarterly",
    SEMI_ANNUAL: labels.semiAnnual ?? "Semi-Annual",
    ANNUAL: labels.annual ?? "Annual",
    EVENT_BASED: labels.eventBased ?? "Event-Based",
    ONE_TIME: labels.oneTime ?? "One-Time",
  };

  const amountTypeLabels: Record<string, string> = {
    FIXED: labels.fixedAmount ?? "Fixed Amount",
    VARIABLE: labels.variableAmount ?? "Variable Amount",
  };

  const donorEligibilityLabels: Record<string, string> = {
    MEMBERS_ONLY: labels.membersOnly ?? "Members Only",
    WALKIN_ONLY: labels.walkinOnly ?? "Walk-in Only",
    BOTH: labels.both ?? "Both Members & Walk-ins",
  };

  const memberAssignmentLabels: Record<string, string> = {
    ALL_ELIGIBLE: labels.allEligible ?? "All Eligible Members",
    SELECTED: labels.selectedMembers ?? "Selected Members",
  };

  const dueGenerationLabels: Record<string, string> = {
    ADMIN: labels.adminGenerated ?? "Admin Generated",
    AUTOMATIC: labels.automaticGenerated ?? "Automatic",
  };

  const settlementPolicyLabels: Record<string, string> = {
    OLDEST_FIRST: labels.oldestFirst ?? "Oldest First (FIFO)",
    ANY_PENDING_PERIOD: labels.anyPendingPeriod ?? "Any Pending Period",
  };

  const fetchPeriods = async () => {
    if (!selectedCollectionId || !selectedYear) return;

    startTransition(async () => {
      setIsLoading(true);
      try {
        const response = await fetch(
          `/api/collections/due-status/periods?collectionId=${selectedCollectionId}&year=${selectedYear}` +
          (selectedFrequency ? `&frequency=${selectedFrequency}` : "") +
          (debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : "") +
          (memberStatusFilter ? `&memberStatus=${memberStatusFilter}` : "")
        );
        if (response.ok) {
          const data = await response.json();
          setPeriods(data.periods || []);
        }
      } catch (err) {
        console.error("Failed to fetch period summaries:", err);
      } finally {
        setIsLoading(false);
      }
    });
  };

  // Fetch periods when filters change
  const fetchPeriodsKey = `${selectedCollectionId}-${selectedYear}-${selectedFrequency}-${debouncedSearch}-${memberStatusFilter}`;
  const [lastFetchPeriodsKey, setLastFetchPeriodsKey] = useState("");

  useEffect(() => {
    if (fetchPeriodsKey !== lastFetchPeriodsKey && selectedCollectionId && selectedYear) {
      setLastFetchPeriodsKey(fetchPeriodsKey);
      fetchPeriods();
    }
  }, [fetchPeriodsKey, lastFetchPeriodsKey, selectedCollectionId, selectedYear, selectedFrequency, debouncedSearch, memberStatusFilter]);

  // Fetch period members when a period is selected
  const fetchPeriodMembers = async (periodKey: string) => {
    if (!selectedCollectionId || !selectedYear) return;

    setSelectedPeriodKey(periodKey);
    startTransition(async () => {
      setIsLoading(true);
      try {
        const response = await fetch(
          `/api/collections/due-status/periods/${periodKey}/members?collectionId=${selectedCollectionId}&year=${selectedYear}`
        );
        if (response.ok) {
          const data = await response.json();
          setPeriodMembers(data.members || []);
          setShowPeriodDetail(true);
        }
      } catch (err) {
        console.error("Failed to fetch period members:", err);
      } finally {
        setIsLoading(false);
      }
    });
  };

  const closePeriodDetail = () => {
    setShowPeriodDetail(false);
    setSelectedPeriodKey(null);
    setPeriodMembers([]);
  };

  const handlePeriodClick = (periodKey: string) => {
    fetchPeriodMembers(periodKey);
  };

  const getFrequencyLabel = (frequency: string) => {
    const freqMap: Record<string, string> = {
      WEEKLY: labels.weekly ?? "Weekly",
      MONTHLY: labels.monthly ?? "Monthly",
      QUARTERLY: labels.quarterly ?? "Quarterly",
      SEMI_ANNUAL: labels.semiAnnual ?? "Semi-Annual",
      ANNUAL: labels.annual ?? "Annual",
      EVENT_BASED: labels.eventBased ?? "Event-Based",
      ONE_TIME: labels.oneTime ?? "One-Time",
    };
    return freqMap[frequency] || frequency;
  };

  const getFrequencyBadge = (frequency: string) => {
    const freqMap: Record<string, { label: string; className: string }> = {
      WEEKLY: { label: labels.weekly ?? "Weekly", className: "bg-purple-100 text-purple-800" },
      MONTHLY: { label: labels.monthly ?? "Monthly", className: "bg-blue-100 text-blue-800" },
      QUARTERLY: { label: labels.quarterly ?? "Quarterly", className: "bg-indigo-100 text-indigo-800" },
      SEMI_ANNUAL: { label: labels.semiAnnual ?? "Semi-Annual", className: "bg-pink-100 text-pink-800" },
      ANNUAL: { label: labels.annual ?? "Annual", className: "bg-red-100 text-red-800" },
      EVENT_BASED: { label: labels.eventBased ?? "Event-Based", className: "bg-orange-100 text-orange-800" },
      ONE_TIME: { label: labels.oneTime ?? "One-Time", className: "bg-teal-100 text-teal-800" },
    };
    const s = freqMap[frequency] || { label: frequency, className: "bg-gray-100 text-gray-600" };
    return <Badge className={cn("text-xs", s.className)}>{s.label}</Badge>;
  };

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { label: string; className: string }> = {
      PAID: { label: labels.paid, className: "bg-green-100 text-green-800" },
      PENDING: { label: labels.pending, className: "bg-yellow-100 text-yellow-800" },
      PARTIAL: { label: labels.partial, className: "bg-blue-100 text-blue-800" },
      NOT_GENERATED: { label: labels.notGenerated, className: "bg-gray-100 text-gray-600" },
    };
    const s = statusMap[status] || { label: status, className: "bg-gray-100 text-gray-600" };
    return <Badge className={cn("text-xs", s.className)}>{s.label}</Badge>;
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Filters Section */}
      <Card className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5 text-[var(--brand-primary)]" />
            {labels.dueStatusOverview}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <NativeField
              label={labels.selectCollection}
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              className="sm:col-span-2 lg:col-span-2"
            >
              <option value="">{labels.selectCollection}</option>
              {collectionDefinitions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeField>

            <NativeField label={labels.selectYear} value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)}>
              {availableYears.map((y) => (
                <option key={y} value={y.toString()}>
                  {y}
                </option>
              ))}
            </NativeField>

            <NativeField label={labels.selectFrequency} value={selectedFrequency} onChange={(e) => setSelectedFrequency(e.target.value)}>
              <option value="">{labels.allStatus}</option>
              {[
                COLLECTION_FREQUENCY.WEEKLY,
                COLLECTION_FREQUENCY.MONTHLY,
                COLLECTION_FREQUENCY.QUARTERLY,
                COLLECTION_FREQUENCY.SEMI_ANNUAL,
                COLLECTION_FREQUENCY.ANNUAL,
                COLLECTION_FREQUENCY.EVENT_BASED,
                COLLECTION_FREQUENCY.ONE_TIME,
              ].map((f) => (
                <option key={f} value={f}>
                  {frequencyLabels[f] || f}
                </option>
              ))}
            </NativeField>

            <NativeField label={labels.memberStatus} value={memberStatusFilter} onChange={(e) => setMemberStatusFilter(e.target.value)}>
              <option value="">{labels.allStatus}</option>
              <option value="ACTIVE">{labels.activeStatus}</option>
              <option value="INACTIVE">{labels.inactiveStatus}</option>
            </NativeField>

            {/* Member search: the icon sits inside the box on the start side (works right-to-left too) */}
            <label className="block min-w-0 sm:col-span-2 lg:col-span-1">
              <span className="mb-1 block text-sm font-medium text-[var(--ink-primary)]">{labels.memberSearch}</span>
              <span className="relative block">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted-new)]" aria-hidden="true" />
                <Input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={labels.memberSearch}
                  className="w-full ps-9"
                  autoComplete="off"
                />
              </span>
            </label>
          </div>
        </CardContent>
      </Card>

      {/* A searched member's dues, across every collection and year */}
      {searching && (
        <section className="space-y-3" aria-live="polite">
          {memberLoading ? (
            <p className="py-6 text-center text-sm text-[var(--ink-muted-new)]">{labels.loadingStatus}</p>
          ) : memberResults.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--ink-muted-new)]">{labels.noDataAvailable}</p>
          ) : (
            memberResults.map((m) => (
              <Card key={m.memberId} className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
                <CardHeader className="pb-2">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                      <User className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere]">{m.memberName}</p>
                      <p className="num text-xs text-[var(--ink-muted-new)]">{m.memberNo}</p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="text-[11px] text-[var(--ink-muted-new)]">{labels.totalOutstanding}</p>
                      <p className={cn("num text-lg font-bold", m.totalOutstandingPaise > 0 ? "text-red-600" : "text-green-600")}>
                        {formatPaise(m.totalOutstandingPaise)}
                      </p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  {m.dues.length === 0 ? (
                    <p className="py-4 text-center text-sm text-[var(--ink-muted-new)]">{labels.noDataAvailable}</p>
                  ) : (
                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {m.dues.map((d) => (
                        <li key={d.id} className="flex items-start justify-between gap-3 py-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere]">{d.collectionName}</p>
                            {d.periodLabel ? <p className="text-sm text-[var(--ink-primary)]">{d.periodLabel}</p> : null}
                            <p className="num text-xs text-[var(--ink-muted-new)]">
                              {labels.dueDate}: {formatDate(new Date(d.dueDate))}
                            </p>
                          </div>
                          <div className="shrink-0 space-y-1 text-end">
                            {getStatusBadge(d.status)}
                            <p className="num text-sm font-medium">{formatPaise(d.expectedAmountPaise)}</p>
                            {d.status !== "PAID" && (
                              <p className="num text-xs text-red-600">
                                {labels.totalOutstanding}: {formatPaise(d.outstandingAmountPaise)}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </section>
      )}

      {/* Collection Info Card */}
      {selectedCollection && (
        <Card className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4 text-sm">
              <div>
                <p className="text-[var(--ink-muted-new)]">{labels.name}</p>
                <p className="font-medium text-[var(--ink-primary)]">{selectedCollection.name}</p>
              </div>
              <div>
                <p className="text-[var(--ink-muted-new)]">{labels.baseCategory}</p>
                <p className="font-medium text-[var(--ink-primary)]">
                  {selectedCollection.baseCategory?.name || "-"}
                </p>
              </div>
              <div>
                <p className="text-[var(--ink-muted-new)]">{labels.subcategory}</p>
                <p className="font-medium text-[var(--ink-primary)]">
                  {selectedCollection.subcategory?.name || "-"}
                </p>
              </div>
              <div>
                <p className="text-[var(--ink-muted-new)]">{labels.frequency}</p>
                <p className="font-medium text-[var(--ink-primary)]">
                  <Badge className="text-xs">{selectedCollection.frequency || "-"}</Badge>
                </p>
              </div>
              <div>
                <p className="text-[var(--ink-muted-new)]">{labels.defaultAmount}</p>
                <p className="font-medium text-[var(--ink-primary)]">
                  {selectedCollection.defaultAmountPaise
                    ? formatPaise(selectedCollection.defaultAmountPaise)
                    : "-"}
                </p>
              </div>
              <div>
                <p className="text-[var(--ink-muted-new)]">{labels.memberAssignment}</p>
                <p className="font-medium text-[var(--ink-primary)]">
                  {memberAssignmentLabels[selectedCollection.memberAssignment || ""] || selectedCollection.memberAssignment || "-"}
                </p>
              </div>
              <div>
                <p className="text-[var(--ink-muted-new)]">{labels.dueGeneration}</p>
                <p className="font-medium text-[var(--ink-primary)]">
                  {dueGenerationLabels[selectedCollection.dueGeneration || ""] || selectedCollection.dueGeneration || "-"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Period Summary Table */}
      {selectedCollection && periods.length > 0 && (
        <Card className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <CardTitle>
                {labels.dueStatus} - {selectedCollection.name} ({labels.year}: {selectedYear})
              </CardTitle>
              <Button variant="outline" size="sm" onClick={fetchPeriods} disabled={isLoading} aria-label={labels.loadingStatus} className="min-h-[44px] self-start sm:self-auto">
                <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} aria-hidden="true" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {periods.length === 0 && !isLoading ? (
              <div className="py-12 text-center text-sm text-[var(--ink-muted-new)]">
                {labels.noDataAvailable}
              </div>
            ) : (
              <>
              <ul className="space-y-3 md:hidden">
                {isLoading ? (
                  <li className="py-6 text-center text-sm">{labels.loadingStatus}</li>
                ) : (
                  periods.map((period) => (
                    <li key={period.periodKey}>
                      <button
                        type="button"
                        onClick={() => handlePeriodClick(period.periodKey)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-white p-3.5 text-start shadow-sm active:bg-[var(--surface-field)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="min-w-0 font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere]">{period.periodLabel}</p>
                          <span className="shrink-0 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-bold text-[var(--brand)]">
                            {labels.generatedMembers}: {period.generatedMemberCount}
                          </span>
                        </div>
                        <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                          <div className="rounded-lg bg-[var(--surface-field)] py-2">
                            <dt className="text-[var(--ink-muted-new)]">{labels.totalExpected}</dt>
                            <dd className="num mt-0.5 text-sm font-semibold">{formatPaise(period.totalExpectedAmountPaise)}</dd>
                          </div>
                          <div className="rounded-lg bg-green-50 py-2">
                            <dt className="text-[var(--ink-muted-new)]">{labels.totalPaid}</dt>
                            <dd className="num mt-0.5 text-sm font-semibold text-green-700">{formatPaise(period.totalPaidAmountPaise)}</dd>
                          </div>
                          <div className="rounded-lg bg-red-50 py-2">
                            <dt className="text-[var(--ink-muted-new)]">{labels.totalOutstanding}</dt>
                            <dd className="num mt-0.5 text-sm font-semibold text-red-700">{formatPaise(period.totalOutstandingPaise)}</dd>
                          </div>
                        </dl>
                      </button>
                    </li>
                  ))
                )}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-[var(--surface-field)]">
                      <TableHead className="w-48">{labels.period}</TableHead>
                      <TableHead className="w-32 text-center">{labels.frequency}</TableHead>
                      <TableHead className="w-28 text-center">{labels.generatedMembers}</TableHead>
                      <TableHead className="w-36 text-right">{labels.totalExpected}</TableHead>
                      <TableHead className="w-36 text-right">{labels.totalPaid}</TableHead>
                      <TableHead className="w-36 text-right">{labels.totalOutstanding}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8">
                          {labels.loadingStatus}
                        </TableCell>
                      </TableRow>
                    ) : (
                      periods.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-8">
                            {labels.noDataAvailable}
                          </TableCell>
                        </TableRow>
                      ) : (
                        periods.map((period) => (
                          <TableRow key={period.periodKey} className="hover:bg-[var(--surface-field)] cursor-pointer" onClick={() => handlePeriodClick(period.periodKey)}>
                            <TableCell className="font-medium">
                              <div>
                                <p className="text-sm text-[var(--ink-primary)]">{period.periodLabel}</p>
                                <p className="text-xs text-[var(--ink-muted-new)]">{period.frequency}</p>
                              </div>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge className="text-xs">{period.frequency}</Badge>
                            </TableCell>
                            <TableCell className="text-center font-bold text-lg text-[var(--brand-primary)] cursor-pointer hover:underline"
                              onClick={(e) => { e.stopPropagation(); handlePeriodClick(period.periodKey); }}>
                              {period.generatedMemberCount}
                            </TableCell>
                            <TableCell className="text-right font-medium">
                              {formatPaise(period.totalExpectedAmountPaise)}
                            </TableCell>
                            <TableCell className="text-right text-green-600">
                              {formatPaise(period.totalPaidAmountPaise)}
                            </TableCell>
                            <TableCell className="text-right text-red-600 font-medium">
                              {formatPaise(period.totalOutstandingPaise)}
                            </TableCell>
                          </TableRow>
                        ))
                      )
                    )}
                  </TableBody>
                </Table>
              </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Member Detail Modal/Slide-over */}
      {showPeriodDetail && selectedPeriodKey && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl bg-[var(--surface-card)] shadow-xl sm:rounded-[var(--radius-card)]">
            <div className="flex items-center justify-between p-4 border-b border-[var(--border-tile)]">
              <div>
                <p className="text-sm text-[var(--ink-muted-new)]">{labels.periodEvent ?? labels.period}</p>
                <p className="font-medium text-[var(--ink-primary)]">
                  {periods.find(p => p.periodKey === selectedPeriodKey)?.periodLabel || selectedPeriodKey}
                </p>
                <p className="text-xs text-[var(--ink-muted-new)]">
                  {periods.find(p => p.periodKey === selectedPeriodKey)?.frequency || ""}
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={closePeriodDetail} aria-label={labels.close} className="h-11 w-11">
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="overflow-auto flex-1 p-4">
              {isLoading ? (
                <div className="text-center py-8 text-[var(--ink-muted-new)]">
                  {labels.loadingStatus}
                </div>
              ) : periodMembers.length === 0 ? (
                <div className="py-12 text-center text-sm text-[var(--ink-muted-new)]">
                  {labels.noDataAvailable}
                </div>
              ) : (
                <>
                <ul className="divide-y divide-[var(--border-subtle)] md:hidden">
                  {periodMembers.map((member) => (
                    <li key={`${member.memberId}-${member.periodId}`} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--ink-primary)] [overflow-wrap:anywhere]">{member.memberName}</p>
                        <p className="num text-xs text-[var(--ink-muted-new)]">{member.memberNo}</p>
                        <p className="num mt-1 text-xs">
                          {labels.paidAmount}: <span className="text-green-700">{formatPaise(member.paidAmountPaise)}</span> / {formatPaise(member.expectedAmountPaise)}
                        </p>
                      </div>
                      <div className="shrink-0 space-y-1 text-end">
                        {getStatusBadge(member.status)}
                        {member.outstandingAmountPaise > 0 && (
                          <p className="num text-xs font-medium text-red-600">{formatPaise(member.outstandingAmountPaise)}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-[var(--surface-field)]">
                        <TableHead className="w-40">{labels.memberName}</TableHead>
                        <TableHead className="w-24 text-center">{labels.memberNo}</TableHead>
                        <TableHead className="w-32">{labels.collectionDefinition}</TableHead>
                        <TableHead className="w-36">{labels.periodEvent}</TableHead>
                        <TableHead className="w-28 text-right">{labels.expectedAmount}</TableHead>
                        <TableHead className="w-28 text-right">{labels.paidAmount}</TableHead>
                        <TableHead className="w-28 text-right">{labels.outstandingAmount}</TableHead>
                        <TableHead className="w-24 text-center">{labels.status}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {periodMembers.map((member) => (
                        <TableRow key={`${member.memberId}-${member.periodId}`} className="hover:bg-[var(--surface-field)]">
                          <TableCell>
                            <div>
                              <p className="text-sm text-[var(--ink-primary)] font-medium">{member.memberName}</p>
                              <p className="text-xs text-[var(--ink-muted-new)]">{member.memberNo}</p>
                            </div>
                          </TableCell>
                          <TableCell className="text-center text-sm text-[var(--ink-muted-new)]">
                            {member.memberNo}
                          </TableCell>
                          <TableCell className="text-sm text-[var(--ink-primary)]">
                            {member.periodLabel || "-"}
                          </TableCell>
                          <TableCell className="text-sm text-[var(--ink-muted-new)]">
                            {member.periodLabel}
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            {formatPaise(member.expectedAmountPaise)}
                          </TableCell>
                          <TableCell className="text-right text-green-600">
                            {formatPaise(member.paidAmountPaise)}
                          </TableCell>
                          <TableCell className="text-right text-red-600 font-medium">
                            {formatPaise(member.outstandingAmountPaise)}
                          </TableCell>
                          <TableCell className="text-center">
                            {getStatusBadge(member.status)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                </>
              )}
            </div>
            <div className="p-4 border-t border-[var(--border-tile)] flex justify-end">
              <Button variant="outline" onClick={closePeriodDetail} className="min-h-[44px] w-full sm:w-auto">
                {labels.close}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}