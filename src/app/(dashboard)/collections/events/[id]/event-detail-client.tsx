"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, HandCoins, Pencil, Trash2, Plus, Lock, ShieldCheck } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { addEventExpenseAction, closeEventAction, deleteEventAction, updateEventAction, type EventActionState } from "@/modules/events/actions";
import type { EventMemberRow, EventSummary } from "@/modules/events/events";
import { formatPaise } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { fill, type EventStrings } from "../strings";

type Filter = "all" | "pending" | "paid";

type ExpenseRow = {
  id: string;
  expenseNo: string;
  date: string;
  payee: string;
  amountPaise: number;
  description: string | null;
  approvalStatus: string;
};

/** YYYY-MM-DD of an instant in IST, for the date input. */
function istDateInput(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

export function EventDetailClient({
  strings: s,
  event: e,
  members,
  expenses,
  canWrite,
  canTakePayment,
  canAddExpense,
  justCreated,
}: {
  strings: EventStrings;
  event: EventSummary;
  members: EventMemberRow[];
  expenses: ExpenseRow[];
  canWrite: boolean;
  canTakePayment: boolean;
  canAddExpense: boolean;
  justCreated: number | null;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();

  const pending = members.filter((m) => m.paidPaise < m.expectedPaise);
  const paid = members.filter((m) => m.paidPaise >= m.expectedPaise);
  const rows = filter === "pending" ? pending : filter === "paid" ? paid : members;
  const remaining = Math.max(e.expectedPaise - e.collectedPaise, 0);
  const pct = e.expectedPaise > 0 ? Math.min(100, Math.round((e.collectedPaise / e.expectedPaise) * 100)) : 0;
  const notStarted = e.memberCount - e.paidCount - e.partialCount;
  const balance = e.collectedPaise - e.spentPaise;
  const isOpen = e.status === "ACTIVE";

  function remove() {
    if (!window.confirm(s.confirmDelete)) return;
    setDeleteError(null);
    startDelete(async () => {
      const res = await deleteEventAction(e.id);
      if (res?.ok) router.push("/collections/events");
      else setDeleteError((s.errors as Record<string, string>)[res?.error ?? ""] ?? s.errors.generic);
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Link href="/collections/events" className="inline-flex items-center gap-1 text-sm text-[var(--ink-muted-new)] hover:text-[var(--ink-primary)]">
        <ArrowLeft className="h-4 w-4" /> {s.back}
      </Link>

      {justCreated !== null ? (
        <p className="rounded-lg border border-[#cfe6da] bg-[var(--success-soft)] px-3 py-2 text-sm font-medium text-[var(--success)]">
          {fill(s.created, { count: justCreated })}
        </p>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)]">{e.name}</h1>
          <p className="mt-0.5 text-sm text-[var(--ink-muted-new)]">
            {e.collectionName} · {formatPaise(e.amountPaise)} {s.perMember} · {s.lastDate}{" "}
            <span className="num">{formatDate(e.dueDate)}</span>
            {e.notes ? ` · ${e.notes}` : ""}
          </p>
        </div>
        {canWrite ? (
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing((v) => !v)}>
              <Pencil className="h-4 w-4" /> {s.edit}
            </Button>
          </div>
        ) : null}
      </div>

      {e.accountType === "AMANAT" || e.accountType === "FUND" ? (
        <p className="flex items-center gap-2 text-xs text-[var(--ink-muted-new)]">
          <ShieldCheck className="h-4 w-4" /> {e.accountType === "AMANAT" ? s.amanatNote : s.fundNote}
        </p>
      ) : null}

      {!isOpen ? (
        <p className="flex items-center gap-2 rounded-lg border border-[var(--border-tile)] bg-[var(--surface-field)] px-3 py-2 text-sm font-medium text-[var(--ink-primary)]">
          <Lock className="h-4 w-4" />
          {e.closeOutcome === "PAYOUT"
            ? fill(s.closedPayout, { amount: formatPaise(e.closeAmountPaise ?? 0), who: e.closeNote ?? "" })
            : e.closeOutcome === "COVERED"
              ? fill(s.closedCovered, { amount: formatPaise(e.closeAmountPaise ?? 0) })
              : e.closeOutcome === "KEPT"
                ? s.closedKept
                : s.closedEven}
        </p>
      ) : null}

      {editing ? <EditEventForm s={s} event={e} onDone={() => setEditing(false)} onDelete={remove} deleting={deleting} deleteError={deleteError} /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label={s.expected} value={formatPaise(e.expectedPaise)} />
        <Stat label={s.collected} value={formatPaise(e.collectedPaise)} tone="brand" />
        <Stat label={s.remaining} value={formatPaise(remaining)} tone={remaining > 0 ? "danger" : undefined} />
        <Stat label={s.spent} value={formatPaise(e.spentPaise)} />
        <Stat
          label={balance >= 0 ? s.leftOver : s.shortBy}
          value={formatPaise(Math.abs(balance))}
          tone={balance >= 0 ? "brand" : "danger"}
        />
        <Stat label={s.members} value={fill(s.membersPaid, { paid: e.paidCount, partial: e.partialCount, pending: notStarted })} small />
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-[var(--surface-field)]">
        <div className="h-full rounded-full bg-[var(--brand-primary)]" style={{ width: `${pct}%` }} />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap gap-2 p-3">
          {(
            [
              ["all", s.all, members.length],
              ["pending", s.pending, pending.length],
              ["paid", s.paid, paid.length],
            ] as const
          ).map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm font-medium",
                filter === key ? "bg-[var(--brand-primary)] text-white" : "border border-[var(--border-tile)] text-[var(--ink-primary)]",
              )}
            >
              {label} ({n})
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-[var(--border-subtle)] text-[11px] uppercase tracking-wide text-[var(--ink-muted)]">
                <th className="px-4 py-2 text-start font-medium">{s.memberNo}</th>
                <th className="px-3 py-2 text-start font-medium">{s.member}</th>
                <th className="px-3 py-2 text-end font-medium">{s.paidAmount}</th>
                <th className="px-3 py-2 text-end font-medium">{s.status}</th>
                {canTakePayment ? <th className="px-4 py-2" /> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const done = m.paidPaise >= m.expectedPaise;
                const part = !done && m.paidPaise > 0;
                return (
                  <tr key={m.dueId} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="num px-4 py-2.5 text-[var(--ink-muted)]">{m.memberNo}</td>
                    <td className="px-3 py-2.5 font-medium text-[var(--ink)]">
                      <Link href={`/members/${m.memberId}`} className="hover:underline">{m.fullName}</Link>
                    </td>
                    <td className="num px-3 py-2.5 text-end">
                      {formatPaise(m.paidPaise)} / {formatPaise(m.expectedPaise)}
                    </td>
                    <td className="px-3 py-2.5 text-end">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          done
                            ? "bg-[var(--success-soft)] text-[var(--success)]"
                            : part
                              ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                              : "bg-[var(--danger-soft)] text-[var(--danger)]",
                        )}
                      >
                        {done ? s.paid : part ? s.partial : s.pending}
                      </span>
                    </td>
                    {canTakePayment ? (
                      <td className="px-4 py-2.5 text-end">
                        {!done && e.status === "ACTIVE" ? (
                          <Link
                            href={`/collections/new?memberId=${m.memberId}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
                          >
                            <HandCoins className="h-3.5 w-3.5" /> {s.takePayment}
                          </Link>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <ExpensesCard s={s} eventId={e.id} expenses={expenses} canAdd={canAddExpense && isOpen} />

      {canWrite && isOpen ? <CloseEventCard s={s} eventId={e.id} balance={balance} settles={e.accountType === "AMANAT"} /> : null}
    </div>
  );
}

function Stat({ label, value, tone, small }: { label: string; value: string; tone?: "brand" | "danger"; small?: boolean }) {
  return (
    <div className="rounded-2xl border border-[var(--border-tile)] bg-[var(--surface-card)] p-3.5">
      <p className="text-xs text-[var(--ink-muted-new)]">{label}</p>
      <p
        className={cn(
          "num mt-1 font-bold",
          small ? "text-sm leading-snug" : "text-xl",
          tone === "brand" ? "text-[var(--brand-primary)]" : tone === "danger" ? "text-[var(--danger)]" : "text-[var(--ink-primary)]",
        )}
      >
        {value}
      </p>
    </div>
  );
}

const inputCls =
  "h-11 w-full rounded-lg border border-[var(--border-tile)] bg-[var(--surface-card)] px-3 text-base text-[var(--ink-primary)] focus:border-[var(--brand-primary)] focus:outline-none";
const labelCls = "mb-1 block text-sm font-semibold text-[var(--ink-primary)]";

function EditEventForm({
  s,
  event: e,
  onDone,
  onDelete,
  deleting,
  deleteError,
}: {
  s: EventStrings;
  event: EventSummary;
  onDone: () => void;
  onDelete: () => void;
  deleting: boolean;
  deleteError: string | null;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<EventActionState, FormData>(async (prev, fd) => {
    const res = await updateEventAction(prev, fd);
    if (res?.ok) {
      onDone();
      router.refresh();
    }
    return res;
  }, undefined);
  const error = state?.error ? (s.errors as Record<string, string>)[state.error] ?? s.errors.generic : null;

  return (
    <Card className="space-y-4 p-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="eventId" value={e.id} />
        <div>
          <label htmlFor="ed-name" className={labelCls}>{s.name}</label>
          <input id="ed-name" name="name" defaultValue={e.name} required minLength={2} maxLength={120} className={inputCls} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ed-amount" className={labelCls}>{s.amount}</label>
            <input id="ed-amount" name="amount" inputMode="numeric" defaultValue={String(e.amountPaise / 100)} required className={cn(inputCls, "num")} />
          </div>
          <div>
            <label htmlFor="ed-due" className={labelCls}>{s.lastDate}</label>
            <input id="ed-due" name="dueDate" type="date" defaultValue={istDateInput(e.dueDate)} required className={inputCls} />
          </div>
        </div>
        <div>
          <label htmlFor="ed-notes" className={labelCls}>{s.notes}</label>
          <textarea id="ed-notes" name="notes" rows={2} defaultValue={e.notes ?? ""} className={cn(inputCls, "h-auto py-2")} />
        </div>
        <p className="text-xs text-[var(--ink-muted-new)]">{s.editNote}</p>
        {error ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p> : null}
        {deleteError ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{deleteError}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onDelete} disabled={deleting} className="text-[var(--danger)]">
            <Trash2 className="h-4 w-4" /> {s.delete}
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onDone}>{s.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? s.saving : s.save}</Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

function istToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function ExpensesCard({ s, eventId, expenses, canAdd }: { s: EventStrings; eventId: string; expenses: ExpenseRow[]; canAdd: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [today] = useState(istToday);
  const [state, action, pending] = useActionState<EventActionState, FormData>(async (prev, fd) => {
    const res = await addEventExpenseAction(prev, fd);
    if (res?.ok) {
      setOpen(false);
      router.refresh();
    }
    return res;
  }, undefined);
  const error = state?.error ? (s.errors as Record<string, string>)[state.error] ?? s.errors.generic : null;

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-[var(--ink-primary)]">{s.expensesTitle}</h2>
        {canAdd ? (
          <Button type="button" size="sm" variant="secondary" onClick={() => setOpen((v) => !v)}>
            <Plus className="h-4 w-4" /> {s.addExpense}
          </Button>
        ) : null}
      </div>

      {open ? (
        <form action={action} className="grid gap-3 rounded-xl border border-[var(--border-tile)] bg-[var(--surface-field)] p-3 sm:grid-cols-2">
          <input type="hidden" name="eventId" value={eventId} />
          <div className="sm:col-span-2">
            <label htmlFor="ex-payee" className={labelCls}>{s.payee}</label>
            <input id="ex-payee" name="payee" required minLength={2} placeholder={s.payeePlaceholder} className={inputCls} />
          </div>
          <div>
            <label htmlFor="ex-amount" className={labelCls}>{s.amount.replace(/\(.*\)/, "").trim()} (₹)</label>
            <input id="ex-amount" name="amount" inputMode="numeric" required className={cn(inputCls, "num")} />
          </div>
          <div>
            <label htmlFor="ex-date" className={labelCls}>{s.date}</label>
            <input id="ex-date" name="date" type="date" required defaultValue={today} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="ex-note" className={labelCls}>{s.note}</label>
            <input id="ex-note" name="note" className={inputCls} />
          </div>
          {error ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)] sm:col-span-2">{error}</p> : null}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{s.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? s.saving : s.save}</Button>
          </div>
        </form>
      ) : null}

      {expenses.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted-new)]">{s.noExpenses}</p>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {expenses.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--ink)]">{x.payee}</p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  <span className="num">{formatDate(x.date)}</span> · <span className="num">{x.expenseNo}</span>
                  {x.description ? ` · ${x.description}` : ""}
                  {x.approvalStatus === "PENDING" ? ` · ${s.pendingApproval}` : ""}
                </p>
              </div>
              <span className={cn("num shrink-0 font-semibold", x.approvalStatus === "REJECTED" ? "text-[var(--ink-muted)] line-through" : "text-[var(--danger)]")}>
                −{formatPaise(x.amountPaise)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function CloseEventCard({ s, eventId, balance, settles }: { s: EventStrings; eventId: string; balance: number; settles: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<EventActionState, FormData>(async (prev, fd) => {
    if (!window.confirm(s.closeConfirm)) return prev;
    const res = await closeEventAction(prev, fd);
    if (res?.ok) router.refresh();
    return res;
  }, undefined);
  const error = state?.error ? (s.errors as Record<string, string>)[state.error] ?? s.errors.generic : null;

  if (!open) {
    return (
      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          <Lock className="h-4 w-4" /> {s.closeTitle}
        </Button>
      </div>
    );
  }

  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-base font-bold text-[var(--ink-primary)]">{s.closeTitle}</h2>
      <form action={action} className="space-y-3">
        <input type="hidden" name="eventId" value={eventId} />
        {!settles ? (
          <p className="rounded-lg bg-[var(--surface-field)] px-3 py-2 text-sm text-[var(--ink-primary)]">{s.closeKept}</p>
        ) : balance > 0 ? (
          <div>
            <label htmlFor="cl-recipient" className={labelCls}>{fill(s.closeLeftOver, { amount: formatPaise(balance) })}</label>
            <input id="cl-recipient" name="recipient" required minLength={2} placeholder={s.recipientPlaceholder} className={inputCls} />
          </div>
        ) : (
          <p className="rounded-lg bg-[var(--surface-field)] px-3 py-2 text-sm text-[var(--ink-primary)]">
            {balance < 0 ? fill(s.closeShort, { amount: formatPaise(-balance) }) : s.closeEven}
          </p>
        )}
        <div>
          <label htmlFor="cl-note" className={labelCls}>{s.closeNoteLabel}</label>
          <input id="cl-note" name="note" className={inputCls} />
        </div>
        <p className="text-xs text-[var(--ink-muted-new)]">{s.stillPending}</p>
        {error ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{s.cancel}</Button>
          <Button type="submit" disabled={pending}>
            <Lock className="h-4 w-4" /> {pending ? s.closing : s.closeButton}
          </Button>
        </div>
      </form>
    </Card>
  );
}
