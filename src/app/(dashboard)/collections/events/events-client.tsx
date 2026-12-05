"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { createEventAction, type EventActionState } from "@/modules/events/actions";
import type { EventSummary } from "@/modules/events/events";
import { formatPaise } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { fill, type EventStrings } from "./strings";

type Member = { id: string; memberNo: string; fullName: string };

/** Today's IST date as YYYY-MM-DD, for the date input's minimum. */
function istToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export function EventsClient({
  strings: s,
  events,
  collections,
  members,
  canWrite,
}: {
  strings: EventStrings;
  events: EventSummary[];
  collections: { id: string; name: string }[];
  members: Member[];
  canWrite: boolean;
}) {
  const [tab, setTab] = useState<"ACTIVE" | "CLOSED">("ACTIVE");
  const shown = events.filter((e) => e.status === tab);
  const count = (st: string) => events.filter((e) => e.status === st).length;

  return (
    <div className={cn("grid gap-5", canWrite && "lg:grid-cols-[1.15fr_1fr]")}>
      <div className="space-y-3">
        <div className="flex gap-2">
          {(["ACTIVE", "CLOSED"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setTab(st)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
                tab === st
                  ? "bg-[var(--brand-primary)] text-white"
                  : "border border-[var(--border-tile)] bg-[var(--surface-card)] text-[var(--ink-primary)]",
              )}
            >
              {st === "ACTIVE" ? s.active : s.closed} ({count(st)})
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <Card className="p-6 text-center text-sm text-[var(--ink-muted-new)]">{s.noEvents}</Card>
        ) : (
          shown.map((e) => <EventCard key={e.id} event={e} s={s} />)
        )}
      </div>

      {canWrite ? <NewEventForm s={s} collections={collections} members={members} /> : null}
    </div>
  );
}

function EventCard({ event: e, s }: { event: EventSummary; s: EventStrings }) {
  const pct = e.expectedPaise > 0 ? Math.min(100, Math.round((e.collectedPaise / e.expectedPaise) * 100)) : 0;
  return (
    <Link
      href={`/collections/events/${e.id}`}
      className="block rounded-2xl border border-[var(--border-tile)] bg-[var(--surface-card)] p-4 transition-colors hover:border-[var(--brand-primary)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-[var(--ink-primary)]">{e.name}</p>
          <p className="text-xs text-[var(--ink-muted-new)]">
            {e.collectionName} · {formatPaise(e.amountPaise)} {s.perMember} · {s.lastDate} <span className="num">{formatDate(e.dueDate)}</span>
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
            e.status === "ACTIVE" ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--surface-field)] text-[var(--ink-muted-new)]",
          )}
        >
          {e.status === "ACTIVE" ? s.active : s.closed}
        </span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-field)]">
        <div className="h-full rounded-full bg-[var(--brand-primary)]" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-[13px] text-[var(--ink-primary)]">
        <span>
          <b className="num">{e.paidCount}</b> / <span className="num">{e.memberCount}</span> {s.paidOf}
        </span>
        <span>
          {s.collected} <b className="num">{formatPaise(e.collectedPaise)}</b> · {s.remaining}{" "}
          <span className="num">{formatPaise(Math.max(e.expectedPaise - e.collectedPaise, 0))}</span>
        </span>
      </div>
    </Link>
  );
}

const inputCls =
  "h-11 w-full rounded-lg border border-[var(--border-tile)] bg-[var(--surface-card)] px-3 text-base text-[var(--ink-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]";
const labelCls = "mb-1 block text-sm font-semibold text-[var(--ink-primary)]";

function NewEventForm({ s, collections, members }: { s: EventStrings; collections: { id: string; name: string }[]; members: Member[] }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<EventActionState, FormData>(createEventAction, undefined);
  const [amount, setAmount] = useState("");
  const [memberMode, setMemberMode] = useState<"all" | "some">("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [minDate] = useState(istToday);

  // Open the new event's page once it exists.
  useEffect(() => {
    if (state?.ok && state.eventId) router.push(`/collections/events/${state.eventId}?created=${state.created ?? 0}`);
  }, [state, router]);

  const amountPaise = Math.round(Number(amount.replace(/[,\s]/g, "")) * 100) || 0;
  const count = memberMode === "all" ? members.length : picked.length;
  const q = search.trim().toLowerCase();
  const filtered = members.filter((m) => !q || m.fullName.toLowerCase().includes(q) || m.memberNo.toLowerCase().includes(q));
  const error = state?.error ? (s.errors as Record<string, string>)[state.error] ?? s.errors.generic : null;

  return (
    <Card className="h-fit space-y-4 p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--ink-primary)]">
        <Plus className="h-5 w-5" /> {s.newEvent}
      </h2>

      {collections.length === 0 ? (
        <p className="rounded-lg bg-[var(--warning-soft)] p-3 text-sm text-[var(--warning)]">{s.noCollections}</p>
      ) : (
        <form action={action} className="space-y-4">
          <div>
            <label htmlFor="ev-name" className={labelCls}>{s.name}</label>
            <input id="ev-name" name="name" required minLength={2} maxLength={120} placeholder={s.namePlaceholder} className={inputCls} />
          </div>

          <div>
            <label htmlFor="ev-collection" className={labelCls}>{s.collection}</label>
            <select id="ev-collection" name="collectionDefinitionId" required className={inputCls} defaultValue={collections[0]?.id}>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-amount" className={labelCls}>{s.amount}</label>
              <input
                id="ev-amount"
                name="amount"
                inputMode="numeric"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="200"
                className={cn(inputCls, "num")}
              />
            </div>
            <div>
              <label htmlFor="ev-due" className={labelCls}>{s.lastDate}</label>
              <input id="ev-due" name="dueDate" type="date" required min={minDate} className={inputCls} />
            </div>
          </div>

          <div>
            <span className={labelCls}>{s.members}</span>
            <input type="hidden" name="memberMode" value={memberMode} />
            <input type="hidden" name="memberIds" value={JSON.stringify(picked)} />
            <div className="flex gap-2">
              {(["all", "some"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setMemberMode(mode)}
                  className={cn(
                    "flex-1 rounded-lg border-2 px-3 py-2.5 text-sm font-medium transition-colors",
                    memberMode === mode
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-primary)]"
                      : "border-[var(--border-tile)] bg-[var(--surface-card)] text-[var(--ink-primary)]",
                  )}
                >
                  {mode === "all" ? `${s.allMembers} (${members.length})` : s.someMembers}
                </button>
              ))}
            </div>
            {memberMode === "some" ? (
              <div className="mt-2 space-y-2 rounded-lg border border-[var(--border-tile)] bg-[var(--surface-field)] p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted-new)]" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={s.searchMembers}
                    className="h-10 w-full rounded-lg border border-[var(--border-tile)] bg-[var(--surface-card)] ps-9 pe-3 text-sm"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPicked((p) => [...new Set([...p, ...filtered.map((m) => m.id)])])}
                    disabled={filtered.length === 0}
                    className="min-h-[40px] rounded-lg border border-[var(--border-tile)] bg-[var(--surface-card)] px-3 text-sm font-semibold text-[var(--brand-primary)] disabled:opacity-50"
                  >
                    {s.selectAll} (<span className="num">{filtered.length}</span>)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPicked([])}
                    disabled={picked.length === 0}
                    className="min-h-[40px] rounded-lg border border-[var(--border-tile)] bg-[var(--surface-card)] px-3 text-sm font-semibold text-[var(--ink-primary)] disabled:opacity-50"
                  >
                    {s.clearAll}
                  </button>
                  <p className="ms-auto text-xs text-[var(--ink-muted-new)]"><span className="num">{picked.length}</span> {s.selected}</p>
                </div>
                <div className="max-h-52 space-y-1 overflow-y-auto">
                  {filtered.map((m) => (
                    <label key={m.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2.5 hover:bg-[var(--surface-card)]">
                      <input
                        type="checkbox"
                        checked={picked.includes(m.id)}
                        onChange={(e) => setPicked((p) => (e.target.checked ? [...p, m.id] : p.filter((id) => id !== m.id)))}
                        className="h-5 w-5"
                      />
                      <span className="text-sm text-[var(--ink-primary)]">{m.fullName}</span>
                      <span className="num ml-auto text-xs text-[var(--ink-muted-new)]">{m.memberNo}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div>
            <label htmlFor="ev-notes" className={labelCls}>{s.notes}</label>
            <textarea id="ev-notes" name="notes" rows={2} maxLength={500} className={cn(inputCls, "h-auto py-2")} />
          </div>

          {amountPaise > 0 && count > 0 ? (
            <p className="rounded-lg bg-[var(--surface-field)] px-3 py-2.5 text-sm text-[var(--ink-primary)]">
              {fill(s.preview, { count, amount: formatPaise(amountPaise), total: formatPaise(amountPaise * count) })}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={pending || count === 0}>
              {pending ? s.creating : s.create}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
