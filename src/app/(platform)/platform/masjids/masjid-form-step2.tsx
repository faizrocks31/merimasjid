"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { createMasjidStep2Action, type MasjidStep2State } from "@/modules/platform/actions";
import { Button, Input } from "@/components/ui";
import { FormAlert, FormField, StepIndicator, useKeepValuesSubmit } from "./form-bits";
import type { STEP2_KEYS } from "@/i18n/platform";

type Labels = Record<(typeof STEP2_KEYS)[number], string>;

export function PlatformMasjidStep2Form({ masjidId, t }: { masjidId: string; t: Labels }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<MasjidStep2State, FormData>(
    (prev, fd) => createMasjidStep2Action(prev, fd),
    undefined,
  );
  const onSubmit = useKeepValuesSubmit(formAction);

  useEffect(() => {
    if (state?.ok) {
      router.push(`/platform/masjids/${masjidId}`);
      router.refresh();
    }
  }, [state, router, masjidId]);

  const fe = state?.fieldErrors ?? {};
  const err = (field: string) => {
    const key = fe[field] as keyof Labels | undefined;
    return key ? (t[key] ?? key) : undefined;
  };

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <StepIndicator step={2} labels={[t.step1, t.step2]} />
      <input type="hidden" name="masjidId" value={masjidId} />
      <FormAlert text={state?.error ? (t[state.code as keyof Labels] ?? state.error) : null} />
      {state?.ok ? (
        <p role="status" className="rounded-lg bg-[var(--success-soft)] px-3 py-2 text-sm font-medium text-[var(--success)]">
          {t.adminCreated}
        </p>
      ) : null}

      <FormField label={t.adminName} htmlFor="adminName" error={err("adminName")}>
        <Input id="adminName" name="adminName" required autoFocus autoComplete="off" placeholder={t.adminNamePh} aria-invalid={!!fe.adminName} />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.adminEmail} htmlFor="adminEmail" error={err("adminEmail")}>
          <Input id="adminEmail" name="adminEmail" type="email" required autoComplete="off" autoCapitalize="none" placeholder="admin@example.com" aria-invalid={!!fe.adminEmail} />
        </FormField>
        <FormField label={t.adminPhone} htmlFor="adminPhone" error={err("adminPhone")}>
          <Input id="adminPhone" name="adminPhone" type="tel" inputMode="numeric" required autoComplete="off" placeholder="98765 43210" aria-invalid={!!fe.adminPhone} />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t.password} htmlFor="password" hint={t.passwordHint} error={err("password")}>
          <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" aria-invalid={!!fe.password} />
        </FormField>
        <FormField label={t.confirmPassword} htmlFor="confirmPassword" error={err("confirmPassword")}>
          <Input id="confirmPassword" name="confirmPassword" type="password" required autoComplete="new-password" aria-invalid={!!fe.confirmPassword} />
        </FormField>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
        <Link href={`/platform/masjids/${masjidId}`}>
          <Button type="button" variant="secondary" className="w-full">
            {t.later}
          </Button>
        </Link>
        <Button type="submit" disabled={pending || state?.ok} className="w-full sm:w-auto">
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          {pending || state?.ok ? t.loading : t.createAdminBtn}
        </Button>
      </div>
    </form>
  );
}
