"use client";

import { useActionState } from "react";
import { setSelfExpenseApprovalAction, type ExpenseState } from "@/modules/expenses/actions";
import { cn } from "@/lib/cn";

/** Admin switch: may an admin approve or reject an expense they entered themselves? */
export function SelfApprovalToggle({
  allowed,
  labels,
}: {
  allowed: boolean;
  labels: { title: string; hint: string; on: string; off: string };
}) {
  const [state, formAction, pending] = useActionState<ExpenseState, FormData>(setSelfExpenseApprovalAction, undefined);

  return (
    <form action={formAction} className="flex items-center justify-between gap-3">
      <input type="hidden" name="allow" value={allowed ? "0" : "1"} />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--ink)]">{labels.title}</p>
        <p className="text-[11px] text-[var(--ink-muted)]">{labels.hint}</p>
        {state?.error ? <p role="alert" className="text-[11px] text-[var(--danger)]">{state.error}</p> : null}
      </div>
      <button
        type="submit"
        role="switch"
        aria-checked={allowed}
        aria-label={labels.title}
        disabled={pending}
        className={cn(
          "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-1 pe-3 text-xs font-semibold transition-colors disabled:opacity-50",
          allowed ? "border-[var(--success)] bg-[var(--success)] text-white" : "border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--ink-muted)]",
        )}
      >
        <span className={cn("h-7 w-7 rounded-full bg-white shadow", allowed ? "order-2" : "")} />
        {allowed ? labels.on : labels.off}
      </button>
    </form>
  );
}
