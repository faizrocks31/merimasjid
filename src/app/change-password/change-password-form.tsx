"use client";

import { useActionState, useEffect, useState } from "react";
import { changePasswordAction, type ChangePasswordState } from "@/modules/auth/password-actions";

type Labels = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  hintMin: string;
  save: string;
  saving: string;
  signOut: string;
  errMismatch: string;
};

const input =
  "h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-base text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/20";

export function ChangePasswordForm({ labels, mustChange, backHref }: { labels: Labels; mustChange: boolean; backHref: string }) {
  const [state, formAction, pending] = useActionState<ChangePasswordState, FormData>(changePasswordAction, undefined);
  const [clientError, setClientError] = useState<string | null>(null);

  useEffect(() => {
    if (state?.redirect) window.location.href = state.redirect;
  }, [state]);

  const error = clientError ?? state?.error ?? null;

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        const fd = new FormData(e.currentTarget);
        if (fd.get("newPassword") !== fd.get("confirmPassword")) {
          e.preventDefault();
          setClientError(labels.errMismatch);
        } else {
          setClientError(null);
        }
      }}
      className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-6 shadow-sm"
    >
      {/* Right after signing in with the first password, it is not asked again. */}
      {mustChange ? null : (
        <label className="block text-sm font-medium text-[var(--ink)]">
          {labels.currentPassword}
          <input name="currentPassword" type="password" autoComplete="current-password" required className={`${input} mt-1`} />
        </label>
      )}
      <label className="block text-sm font-medium text-[var(--ink)]">
        {labels.newPassword}
        <input name="newPassword" type="password" autoComplete="new-password" required minLength={8} className={`${input} mt-1`} />
        <span className="mt-1 block text-xs font-normal text-[var(--ink-muted)]">{labels.hintMin}</span>
      </label>
      <label className="block text-sm font-medium text-[var(--ink)]">
        {labels.confirmPassword}
        <input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} className={`${input} mt-1`} />
      </label>

      {error ? (
        <p role="alert" className="rounded-lg border border-[#f0cfcf] bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? labels.saving : labels.save}
      </button>

      {/* A plain link: a prefetched Link to a GET logout route would sign the user out. */}
      {mustChange ? (
        <a href="/logout" className="block text-center text-xs text-[var(--ink-muted)] underline-offset-2 hover:underline">
          {labels.signOut}
        </a>
      ) : (
        <a href={backHref} className="block text-center text-xs text-[var(--ink-muted)] underline-offset-2 hover:underline">
          ←
        </a>
      )}
    </form>
  );
}
