"use client";

import { useActionState } from "react";
import { approveExpenseAction, type ExpenseState } from "@/modules/expenses/actions";
import { Button } from "@/components/ui";

export function ExpenseDecision({
  expenseId,
  approveLabel,
  rejectLabel,
}: {
  expenseId: string;
  approveLabel: string;
  rejectLabel: string;
}) {
  const [state, formAction, pending] = useActionState<ExpenseState, FormData>(approveExpenseAction, undefined);

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction} className="flex gap-1">
        <input type="hidden" name="expenseId" value={expenseId} />
        <Button type="submit" name="decision" value="APPROVED" size="sm" variant="secondary" disabled={pending}>
          {approveLabel}
        </Button>
        <Button type="submit" name="decision" value="REJECTED" size="sm" variant="ghost" disabled={pending}>
          {rejectLabel}
        </Button>
      </form>
      {state?.error ? (
        <p role="alert" className="max-w-[16rem] text-end text-[11px] font-medium text-[var(--danger)]">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
