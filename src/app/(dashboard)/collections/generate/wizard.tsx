"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Wand2, Check, ArrowRight, ArrowLeft, ChevronLeft, ChevronRight, Search, AlertCircle } from "lucide-react";
import { Button, Card, CardBody, CardHeader, CardTitle, Badge } from "@/components/ui";
import { dueSlotStatusAction, generateDuesForSlotsAction } from "@/modules/collections/actions";
import { slotsPerYear, slotKey, parseSlotKey } from "@/lib/dues-slots";
import { cn } from "@/lib/cn";
import type { Locale } from "@/i18n/config";
import { intlLocale, type WizardStrings } from "./strings";

type CollectionDefinition = {
  id: string;
  name: string;
  frequency: string;
  defaultAmountPaise: number | null;
  memberAssignment: string;
};

type Member = { id: string; memberNo: string; fullName: string; phone?: string | null };

type Status = { totalMembers: number; existing: Record<string, number> };

const STEPS = 4;

/** IST calendar year right now. */
function currentYear(): number {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric" }).format(new Date()));
}

function canGenerate(c: { frequency: string; defaultAmountPaise: number | null }): boolean {
  return slotsPerYear(c.frequency) > 0 && (c.defaultAmountPaise ?? 0) > 0;
}

export function DueGenerationWizard({
  strings: s,
  locale,
  collectionDefinitions,
  members,
  canEditDefinitions = false,
  initialCategoryId,
  initialSlot,
}: {
  strings: WizardStrings;
  locale: Locale;
  collectionDefinitions: CollectionDefinition[];
  members: Member[];
  /** Show an Edit link on each collection (opens it in Settings). */
  canEditDefinitions?: boolean;
  /** Pre-selected from a dashboard reminder ("?collection=…&slot=2026-11"). */
  initialCategoryId?: string;
  initialSlot?: string;
}) {
  const router = useRouter();
  const preset = collectionDefinitions.find((c) => c.id === initialCategoryId && slotsPerYear(c.frequency) > 0);
  const presetSlot = preset && initialSlot ? parseSlotKey(initialSlot) : null;
  const [step, setStep] = useState(preset ? 2 : 1);
  const [isPending, startTransition] = useTransition();

  const [categoryId, setCategoryId] = useState(preset?.id ?? "");
  const category = collectionDefinitions.find((c) => c.id === categoryId);
  // Definitions that generate dues come first; the ones that cannot sit below.
  const orderedDefinitions = [...collectionDefinitions].sort(
    (a, b) => Number(canGenerate(b)) - Number(canGenerate(a)) || a.name.localeCompare(b.name),
  );
  const perYear = category ? slotsPerYear(category.frequency) : 0;
  const yearly = perYear === 1;

  // Members: "all" leaves the choice to the collection's own setting.
  const [memberMode, setMemberMode] = useState<"all" | "some">(preset?.memberAssignment === "SELECTED" ? "some" : "all");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  // Period
  const [thisYear] = useState(currentYear);
  const [viewYear, setViewYear] = useState(presetSlot?.year ?? thisYear);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(presetSlot ? [slotKey(presetSlot)] : []));
  const [annualDueDate, setAnnualDueDate] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [result, setResult] = useState<{ created: number; skipped: number; errors: string[] } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const chosenMemberIds = memberMode === "some" ? memberIds : undefined;
  const yearChoices = useMemo(() => [thisYear - 2, thisYear - 1, thisYear, thisYear + 1, thisYear + 2], [thisYear]);
  const statusYears = yearly ? yearChoices : [viewYear];

  // Load which months/years already exist whenever the view changes.
  const statusKey = `${categoryId}|${statusYears.join(",")}|${memberMode}|${memberIds.join(",")}`;
  useEffect(() => {
    if (step < 3 || !categoryId || perYear === 0) return;
    let cancelled = false;
    dueSlotStatusAction(categoryId, statusYears, chosenMemberIds).then((res) => {
      if (cancelled) return;
      setStatusError(res.error || !res.status ? (res.error ?? s.errorGeneric) : null);
      if (res.status)
        setStatus((prev) => ({
          totalMembers: res.status!.totalMembers,
          existing: { ...(prev?.existing ?? {}), ...res.status!.existing, ...zeroFill(statusYears, perYear, res.status!.existing) },
        }));
    });
    return () => {
      cancelled = true;
    };
    // statusKey captures every input of the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusKey, step]);

  const monthName = useMemo(() => {
    const f = new Intl.DateTimeFormat(intlLocale(locale), { month: "long", timeZone: "UTC" });
    return (m: number) => f.format(new Date(Date.UTC(2000, m, 1)));
  }, [locale]);

  /** Chip text for a slot inside its year. */
  function slotName(index: number): string {
    if (perYear === 12) return monthName(index);
    const months = 12 / perYear;
    return `${monthName(index * months)}–${monthName(index * months + months - 1)}`;
  }
  function slotLabel(key: string): string {
    const slot = parseSlotKey(key)!;
    return yearly ? String(slot.year) : `${slotName(slot.index)} ${slot.year}`;
  }

  const total = status?.totalMembers ?? 0;
  const existingFor = (key: string) => status?.existing[key] ?? 0;
  const isComplete = (key: string) => total > 0 && existingFor(key) >= total;

  const pickedKeys = [...picked].sort((a, b) => {
    const x = parseSlotKey(a)!, y = parseSlotKey(b)!;
    return x.year - y.year || x.index - y.index;
  });
  const totalNew = pickedKeys.reduce((sum, k) => sum + Math.max(total - existingFor(k), 0), 0);

  function togglePick(key: string) {
    setPicked((prev) => {
      const next = new Set(yearly ? [] : prev);
      if (prev.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function chooseCategory(id: string) {
    const c = collectionDefinitions.find((x) => x.id === id);
    setCategoryId(id);
    setPicked(new Set());
    setStatus(null);
    setAnnualDueDate("");
    // Follow the collection's own setting by default.
    setMemberMode(c?.memberAssignment === "SELECTED" ? "some" : "all");
    setMemberIds([]);
  }

  function changeMembers(mode: "all" | "some", ids: string[]) {
    setMemberMode(mode);
    setMemberIds(ids);
    setPicked(new Set());
    setStatus(null);
  }

  function generate() {
    setActionError(null);
    startTransition(async () => {
      const res = await generateDuesForSlotsAction({
        categoryId,
        slotKeys: pickedKeys,
        memberIds: chosenMemberIds,
        annualDueDate: yearly && annualDueDate ? annualDueDate : null,
      });
      if (res?.ok) {
        setResult({ created: res.created ?? 0, skipped: res.skipped ?? 0, errors: res.errors ?? [] });
      } else {
        setActionError(res?.error || s.errorGeneric);
      }
    });
  }

  function startOver() {
    setResult(null);
    setPicked(new Set());
    setStatus(null);
    setStep(3);
  }

  const filteredMembers = members.filter((m) => {
    const q = search.trim().toLowerCase();
    return !q || m.fullName.toLowerCase().includes(q) || m.memberNo.toLowerCase().includes(q);
  });

  const freqLabel = (f: string) =>
    ({ MONTHLY: s.monthly, QUARTERLY: s.quarterly, SEMI_ANNUAL: s.halfYearly, ANNUAL: s.yearly })[f] ?? f;

  const canNext =
    (step === 1 && !!category && perYear > 0) ||
    (step === 2 && (memberMode === "all" || memberIds.length > 0)) ||
    (step === 3 && picked.size > 0);

  const stepTitles = [s.stepCategory, s.stepMembers, s.stepPeriod, s.stepReview];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Stepper */}
      <div className="flex items-center justify-between rounded-xl border border-[var(--border-tile)] bg-[var(--surface-card)] p-4 shadow-sm">
        {stepTitles.map((title, i) => {
          const num = i + 1;
          return (
            <div key={num} className="flex items-center gap-2">
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors",
                  step === num
                    ? "bg-[var(--brand-primary)] text-white"
                    : step > num
                      ? "bg-[var(--success)] text-white"
                      : "bg-[var(--surface-field)] text-[var(--ink-muted-new)]",
                )}
              >
                {step > num ? <Check className="h-4 w-4" /> : num}
              </div>
              <span className={cn("hidden md:inline text-xs font-medium", step === num ? "text-[var(--brand-primary)]" : "text-[var(--ink-muted-new)]")}>
                {title}
              </span>
              {num < STEPS && <div className="hidden lg:block h-px w-8 bg-[var(--border-tile)] mx-2" />}
            </div>
          );
        })}
      </div>

      {/* Step 1: collection */}
      {step === 1 && (
        <Card className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
          <CardHeader>
            <CardTitle>{s.selectCategory}</CardTitle>
            <p className="text-sm text-[var(--ink-muted-new)]">{s.selectCategoryDesc}</p>
          </CardHeader>
          <CardBody className="space-y-4 pt-0">
            {collectionDefinitions.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--ink-muted-new)]">{s.noCategories}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {orderedDefinitions.map((cat) => {
                  const supported = canGenerate(cat);
                  return (
                    <div key={cat.id} className="relative">
                    <button
                      type="button"
                      disabled={!supported}
                      onClick={() => chooseCategory(cat.id)}
                      className={cn(
                        "flex w-full flex-col rounded-xl border-2 p-4 pb-12 text-start transition-all",
                        !supported && "cursor-not-allowed opacity-50",
                        categoryId === cat.id
                          ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] shadow-[0_0_0_2px_var(--brand-soft)]"
                          : "border-[var(--border-tile)] bg-[var(--surface-card)]",
                        supported && categoryId !== cat.id && "hover:border-[var(--brand-primary)] hover:bg-[var(--brand-soft)]",
                      )}
                    >
                      <div className="mb-1 flex w-full items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--ink-primary)]">{cat.name}</span>
                        {supported ? <Badge tone="neutral">{freqLabel(cat.frequency)}</Badge> : null}
                      </div>
                      {supported ? (
                        <p className="text-xs font-medium text-[var(--brand-primary)]">
                          ₹{((cat.defaultAmountPaise ?? 0) / 100).toLocaleString("en-IN")} {s.amountEach}
                        </p>
                      ) : (
                        <p className="text-xs text-[var(--ink-muted-new)]">
                          {slotsPerYear(cat.frequency) > 0 ? s.noAmount : s.notByPeriod}
                        </p>
                      )}
                    </button>
                    {canEditDefinitions ? (
                      <Link
                        href={`/settings?tab=collections&edit=${cat.id}&from=generate`}
                        className="absolute bottom-2 end-2 inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-tile)] bg-white px-3 text-xs font-semibold text-[var(--brand-primary)] hover:bg-[var(--brand-soft)]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> {s.editCollection}
                      </Link>
                    ) : null}
                    </div>
                  );
                })}
              </div>
            )}
            <Nav s={s} onNext={() => setStep(2)} canNext={canNext} />
          </CardBody>
        </Card>
      )}

      {/* Step 2: members */}
      {step === 2 && category && (
        <Card className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
          <CardHeader>
            <CardTitle>{s.membersTitle}</CardTitle>
            <p className="text-sm text-[var(--ink-muted-new)]">{s.membersDesc}</p>
          </CardHeader>
          <CardBody className="space-y-4 pt-0">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Choice active={memberMode === "all"} onClick={() => changeMembers("all", [])}>
                {category.memberAssignment === "SELECTED" ? s.assignedMembers : s.allMembers}
              </Choice>
              <Choice active={memberMode === "some"} onClick={() => changeMembers("some", memberIds)}>
                {s.someMembers}
              </Choice>
            </div>

            {memberMode === "some" && (
              <div className="space-y-3 rounded-xl border border-[var(--border-tile)] bg-[var(--surface-field)] p-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted-new)]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={s.searchMembers}
                    className="w-full rounded-lg border border-[var(--border-tile)] bg-[var(--surface-card)] py-2 pl-9 pr-3 text-sm text-[var(--ink-primary)] focus:border-[var(--brand-primary)] focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--ink-primary)]">
                    <input
                      type="checkbox"
                      checked={members.length > 0 && memberIds.length === members.length}
                      onChange={(e) => changeMembers("some", e.target.checked ? members.map((m) => m.id) : [])}
                      className="h-4 w-4 rounded border-[var(--border-tile)]"
                    />
                    {s.selectAll}
                  </label>
                  <span className="text-xs text-[var(--ink-muted-new)]">
                    {memberIds.length} / {members.length} {s.selected}
                  </span>
                </div>
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {filteredMembers.map((m) => (
                    <label key={m.id} className="flex cursor-pointer items-center gap-3 rounded-lg p-2 hover:bg-[var(--surface-card)]">
                      <input
                        type="checkbox"
                        checked={memberIds.includes(m.id)}
                        onChange={(e) =>
                          changeMembers("some", e.target.checked ? [...memberIds, m.id] : memberIds.filter((id) => id !== m.id))
                        }
                        className="h-4 w-4 rounded border-[var(--border-tile)]"
                      />
                      <span className="text-sm text-[var(--ink-primary)]">{m.fullName}</span>
                      <span className="ml-auto text-xs text-[var(--ink-muted-new)]">{m.memberNo}</span>
                    </label>
                  ))}
                  {filteredMembers.length === 0 && <p className="py-4 text-center text-sm text-[var(--ink-muted-new)]">{s.noMembers}</p>}
                </div>
              </div>
            )}
            <Nav s={s} onBack={() => setStep(1)} onNext={() => setStep(3)} canNext={canNext} />
          </CardBody>
        </Card>
      )}

      {/* Step 3: months / year */}
      {step === 3 && category && (
        <Card className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
          <CardHeader>
            <CardTitle>{yearly ? s.periodTitleYearly : s.periodTitleMonthly}</CardTitle>
            <p className="text-sm text-[var(--ink-muted-new)]">{s.periodDesc}</p>
          </CardHeader>
          <CardBody className="space-y-4 pt-0">
            {!yearly && (
              <div className="flex items-center justify-center gap-4">
                <button type="button" aria-label="Previous year" onClick={() => setViewYear((y) => y - 1)} className="rounded-lg p-2 hover:bg-[var(--surface-field)]">
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <span className="num min-w-16 text-center text-lg font-semibold text-[var(--ink-primary)]">{viewYear}</span>
                <button type="button" aria-label="Next year" onClick={() => setViewYear((y) => y + 1)} className="rounded-lg p-2 hover:bg-[var(--surface-field)]">
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            )}

            {statusError ? <ErrorNote>{statusError}</ErrorNote> : null}

            <div className={cn("grid gap-2", yearly ? "grid-cols-3 sm:grid-cols-5" : perYear === 12 ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-2")}>
              {(yearly ? yearChoices.map((y) => ({ year: y, index: 0 })) : Array.from({ length: perYear }, (_, i) => ({ year: viewYear, index: i }))).map(
                (slot) => {
                  const key = slotKey(slot);
                  const loading = status === null || !(key in status.existing);
                  const complete = !loading && isComplete(key);
                  const partial = !loading && !complete && existingFor(key) > 0;
                  const on = picked.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={loading || complete}
                      onClick={() => togglePick(key)}
                      aria-pressed={on}
                      title={complete ? s.alreadyCreated : undefined}
                      className={cn(
                        "flex min-h-14 flex-col items-center justify-center rounded-xl border-2 px-2 py-2 text-sm font-medium transition-all",
                        complete && "cursor-not-allowed border-[var(--border-tile)] bg-[var(--surface-field)] text-[var(--ink-muted-new)]",
                        loading && "animate-pulse cursor-wait border-[var(--border-tile)] text-[var(--ink-muted-new)]",
                        !complete && !loading && on && "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white",
                        !complete && !loading && !on && "border-[var(--border-tile)] bg-[var(--surface-card)] text-[var(--ink-primary)] hover:border-[var(--brand-primary)]",
                      )}
                    >
                      <span className="flex items-center gap-1">
                        {complete ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : null}
                        {yearly ? slot.year : slotName(slot.index)}
                      </span>
                      {complete ? <span className="text-[10px]">{s.alreadyCreated}</span> : null}
                      {partial ? (
                        <span className={cn("num text-[10px]", on ? "text-white/80" : "text-[var(--ink-muted-new)]")}>
                          {existingFor(key)}/{total} {s.partlyCreated}
                        </span>
                      ) : null}
                    </button>
                  );
                },
              )}
            </div>

            {yearly && (
              <div className="space-y-1">
                <label htmlFor="annual-due" className="block text-sm font-medium text-[var(--ink-primary)]">
                  {s.lastDate}
                </label>
                <input
                  id="annual-due"
                  type="date"
                  value={annualDueDate}
                  onChange={(e) => setAnnualDueDate(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[var(--border-tile)] bg-[var(--surface-card)] px-3 text-base text-[var(--ink-primary)] focus:border-[var(--brand-primary)] focus:outline-none sm:w-64"
                />
                <p className="text-xs text-[var(--ink-muted-new)]">{s.lastDateHelp}</p>
              </div>
            )}

            <Nav s={s} onBack={() => setStep(2)} onNext={() => setStep(4)} canNext={canNext} />
          </CardBody>
        </Card>
      )}

      {/* Step 4: review + result */}
      {step === 4 && category && (
        <Card className="rounded-[var(--radius-card)] border-[var(--border-tile)] bg-[var(--surface-card)]">
          <CardHeader>
            <CardTitle>{result ? s.resultTitle : s.reviewTitle}</CardTitle>
          </CardHeader>
          <CardBody className="space-y-5 pt-0">
            {result ? (
              <div className="space-y-4 rounded-xl border border-[#cfe6da] bg-[var(--success-soft)] p-5 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--success)] text-white">
                  <Check className="h-6 w-6" />
                </div>
                <div className="flex justify-center gap-8">
                  <div>
                    <p className="num text-2xl font-bold text-[var(--ink-primary)]">{result.created}</p>
                    <p className="text-xs text-[var(--ink-muted-new)]">{s.created}</p>
                  </div>
                  <div>
                    <p className="num text-2xl font-bold text-[var(--ink-primary)]">{result.skipped}</p>
                    <p className="text-xs text-[var(--ink-muted-new)]">{s.skipped}</p>
                  </div>
                </div>
                {result.errors.length > 0 && (
                  <ErrorNote>
                    {result.errors.map((e, i) => (
                      <span key={i} className="block">
                        {e}
                      </span>
                    ))}
                  </ErrorNote>
                )}
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={startOver}>
                    {s.more}
                  </Button>
                  <Button type="button" onClick={() => router.push("/collections/due-status")}>
                    {s.done}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-3 rounded-xl border border-[var(--border-tile)] bg-[var(--surface-field)] p-4 text-sm">
                  <Row label={s.collection} value={category.name} />
                  <Row label={s.members} value={String(total)} />
                  <div className="space-y-1.5 border-t border-[var(--border-tile)] pt-3">
                    {pickedKeys.map((k) => {
                      const have = existingFor(k);
                      return (
                        <div key={k} className="flex items-center justify-between gap-3">
                          <span className="font-medium text-[var(--ink-primary)]">{slotLabel(k)}</span>
                          <span className="num text-xs text-[var(--ink-muted-new)]">
                            <span className="font-semibold text-[var(--brand-primary)]">
                              {Math.max(total - have, 0)} {s.newDues}
                            </span>
                            {have > 0 ? ` · ${have} ${s.willSkip}` : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {yearly ? <Row label={s.lastDate} value={annualDueDate ? annualDueDate.split("-").reverse().join("-") : `31-12-${pickedKeys[0]?.slice(0, 4) ?? ""}`} /> : null}
                  <div className="flex items-center justify-between border-t border-[var(--border-tile)] pt-3">
                    <span className="font-semibold text-[var(--ink-primary)]">{s.totalNew}</span>
                    <span className="num text-lg font-bold text-[var(--brand-primary)]">{totalNew}</span>
                  </div>
                </div>

                {totalNew === 0 ? <ErrorNote>{s.nothingNew}</ErrorNote> : null}
                {actionError ? <ErrorNote>{actionError}</ErrorNote> : null}

                <div className="flex justify-between border-t border-[var(--border-tile)] pt-4">
                  <Button type="button" variant="secondary" onClick={() => setStep(3)} disabled={isPending} className="gap-2">
                    <ArrowLeft className="h-4 w-4" /> {s.back}
                  </Button>
                  <Button type="button" onClick={generate} disabled={isPending || totalNew === 0} className="gap-2">
                    <Wand2 className="h-4 w-4" /> {isPending ? s.generating : s.generate}
                  </Button>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}

/** Marks slots with no existing dues as 0, so the chip knows it has loaded. */
function zeroFill(years: number[], perYear: number, existing: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const year of years) {
    for (let index = 0; index < perYear; index++) {
      const key = slotKey({ year, index });
      out[key] = existing[key] ?? 0;
    }
  }
  return out;
}

function Nav({ s, onBack, onNext, canNext }: { s: WizardStrings; onBack?: () => void; onNext: () => void; canNext: boolean }) {
  return (
    <div className={cn("flex border-t border-[var(--border-tile)] pt-4", onBack ? "justify-between" : "justify-end")}>
      {onBack ? (
        <Button type="button" variant="secondary" onClick={onBack} className="gap-2">
          <ArrowLeft className="h-4 w-4" /> {s.back}
        </Button>
      ) : null}
      <Button type="button" onClick={onNext} disabled={!canNext} className="gap-2">
        {s.next} <ArrowRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex-1 rounded-xl border-2 p-3 text-sm font-medium transition-all",
        active
          ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-primary)] shadow-[0_0_0_2px_var(--brand-soft)]"
          : "border-[var(--border-tile)] bg-[var(--surface-card)] text-[var(--ink-primary)]",
      )}
    >
      {children}
    </button>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[var(--ink-muted-new)]">{label}</span>
      <span className="font-semibold text-[var(--ink-primary)]">{value}</span>
    </div>
  );
}

function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-[#f0cfcf] bg-[var(--danger-soft)] px-3 py-2 text-left text-xs font-medium text-[var(--danger)]">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
