"use client";

import { useActionState } from "react";
import { Check, X } from "lucide-react";
import { approveExpenseAction, type ExpenseState } from "@/modules/expenses/actions";

/**
 * Approve / reject buttons for one pending expense.
 *
 * Each button is its own form with its own hidden "decision" value, so the
 * choice never depends on which button the browser reports as the submitter.
 * Rejecting asks once for confirmation.
 */
export function ExpenseDecision({
  expenseId,
  approveLabel,
  rejectLabel,
  rejectConfirm,
}: {
  expenseId: string;
  approveLabel: string;
  rejectLabel: string;
  rejectConfirm: string;
}) {
  const [state, formAction, pending] = useActionState<ExpenseState, FormData>(approveExpenseAction, undefined);

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-1.5">
        <form action={formAction}>
          <input type="hidden" name="expenseId" value={expenseId} />
          <input type="hidden" name="decision" value="APPROVED" />
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--success)] bg-[var(--success)] px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" /> {approveLabel.replace(/^✓\s*/, "")}
          </button>
        </form>
        <form
          action={formAction}
          onSubmit={(e) => {
            if (!window.confirm(rejectConfirm)) e.preventDefault();
          }}
        >
          <input type="hidden" name="expenseId" value={expenseId} />
          <input type="hidden" name="decision" value="REJECTED" />
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--danger)] bg-white px-3 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft,#fdecec)] disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" /> {rejectLabel.replace(/^✕\s*/, "")}
          </button>
        </form>
      </div>
      {state?.error ? (
        <p role="alert" className="max-w-[16rem] text-end text-[11px] font-medium text-[var(--danger)]">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
