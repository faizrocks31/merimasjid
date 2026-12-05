"use client";

import { useActionState, useState, useTransition, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Save } from "lucide-react";
import { createMemberAction, type MemberFormState } from "@/modules/members/actions";
import { Button, Input, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  STEP1_FIELDS,
  STEP2_FIELDS,
  validateStep1,
  validateStep2,
  type MemberFormError,
} from "@/modules/members/new-member-validation";
import type { MemberWizardStrings } from "./wizard-strings";

type Labels = Record<string, string>;

function generateIdempotencyKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 10)}`;
}

/** Today's IST date as YYYY-MM-DD. */
function istToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function Field({
  label,
  name,
  error,
  hint,
  required,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={`m-${name}`} className="mb-1.5 block text-sm font-medium text-[var(--ink)]">
        {label}
        {required ? <span className="ms-0.5 text-[var(--danger)]" aria-hidden="true">*</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`m-${name}-error`} role="alert" className="mt-1 text-sm font-medium text-[var(--danger)]">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-[var(--ink-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

export function MemberForm({ labels, strings: s }: { labels: Labels; strings: MemberWizardStrings }) {
  const [state, formAction, pending] = useActionState<MemberFormState, FormData>(createMemberAction, undefined);
  const [, startTransition] = useTransition();
  const [idempotencyKey] = useState(generateIdempotencyKey);
  const [today] = useState(istToday);

  const [step, setStep] = useState<1 | 2>(1);
  const [v, setV] = useState({
    fullName: "",
    fatherName: "",
    phone: "",
    address: "",
    alternatePhone: "",
    email: "",
    joinDate: today,
    status: "ACTIVE",
  });
  // Fields whose error may be shown: left once (blur) or after a save/next try.
  const [shown, setShown] = useState<Set<string>>(new Set());
  // Errors the server sent back; a field's server error goes away when it is edited.
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [lastState, setLastState] = useState<MemberFormState>(undefined);

  // New answer from the server: show its field errors, on the step they belong to.
  if (state !== lastState) {
    setLastState(state);
    const fe = state?.fieldErrors ?? {};
    setServerErrors(fe);
    const names = Object.keys(fe);
    if (names.length > 0) {
      setShown((p) => new Set([...p, ...names]));
      setStep(names.some((n) => (STEP1_FIELDS as readonly string[]).includes(n)) ? 1 : 2);
    }
  }

  const errs1 = validateStep1(v);
  const errs2 = validateStep2(v, v.phone, today);
  const clientErrors: Record<string, MemberFormError | undefined> = { ...errs1, ...errs2 };

  const errorText = (name: string): string | undefined => {
    if (!shown.has(name)) return undefined;
    const c = clientErrors[name];
    if (c) return s.errors[c];
    return serverErrors[name];
  };
  const touch = (name: string) => setShown((p) => (p.has(name) ? p : new Set([...p, name])));
  const set = (name: keyof typeof v, value: string) => {
    setV((p) => ({ ...p, [name]: value }));
    setServerErrors((p) => {
      if (!(name in p)) return p;
      const rest = { ...p };
      delete rest[name];
      return rest;
    });
  };
  const fieldProps = (name: keyof typeof v) => ({
    id: `m-${name}`,
    name,
    value: v[name],
    disabled: pending,
    "aria-invalid": errorText(name) ? true : undefined,
    "aria-describedby": errorText(name) ? `m-${name}-error` : undefined,
    onChange: (e: { target: { value: string } }) => set(name, e.target.value),
    onBlur: () => touch(name),
  });

  const stepHasError = (fields: readonly string[]) => fields.some((f) => clientErrors[f]);

  const goNext = () => {
    if (stepHasError(STEP1_FIELDS)) {
      setShown((p) => new Set([...p, ...STEP1_FIELDS]));
      return;
    }
    setStep(2);
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Save is allowed from step 1 alone, but every field is checked.
    if (stepHasError(STEP1_FIELDS)) {
      setShown((p) => new Set([...p, ...STEP1_FIELDS]));
      setStep(1);
      return;
    }
    if (stepHasError(STEP2_FIELDS)) {
      setShown((p) => new Set([...p, ...STEP2_FIELDS]));
      setStep(2);
      return;
    }
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  };

  const anyShownError = [...STEP1_FIELDS, ...STEP2_FIELDS].some((f) => errorText(f));
  const banner = state?.error && !Object.keys(state.fieldErrors ?? {}).length ? state.error : anyShownError ? s.fixErrors : null;

  const stepLabels = [s.step1, s.step2];

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-2 text-xs text-[var(--ink-muted)]">
        {labels.portalLoginHint}
      </p>

      {/* Step indicator */}
      <div>
        <p className="mb-2 text-sm font-semibold text-[var(--ink)]">{s.stepOf.replace("{n}", String(step))}</p>
        <ol className="grid grid-cols-2 gap-2">
          {stepLabels.map((label, i) => {
            const n = i + 1;
            const done = n < step;
            const current = n === step;
            return (
              <li key={label} aria-current={current ? "step" : undefined}>
                <button
                  type="button"
                  onClick={() => (n === 1 ? setStep(1) : goNext())}
                  className={cn(
                    "flex min-h-[44px] w-full items-center gap-2 rounded-lg border-b-4 px-2 text-start text-sm font-medium",
                    current ? "border-[var(--brand)] text-[var(--ink)]" : done ? "border-[var(--success)] text-[var(--success)]" : "border-[var(--border-subtle)] text-[var(--ink-muted)]",
                  )}
                >
                  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", current ? "bg-[var(--brand)] text-white" : done ? "bg-[var(--success)] text-white" : "bg-[var(--surface)]")}>
                    {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : n}
                  </span>
                  {label}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {banner ? (
        <p role="alert" className="rounded-lg border border-[#f0cfcf] bg-[var(--danger-soft)] px-3 py-2 text-sm font-medium text-[var(--danger)]">
          {banner}
        </p>
      ) : null}

      {/* Both steps stay in the page, so every field is always submitted. */}
      <section hidden={step !== 1} className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4">
        <p className="text-xs text-[var(--ink-muted)]">{s.step1Hint}</p>
        <Field label={labels.fullName} name="fullName" error={errorText("fullName")} required>
          <Input {...fieldProps("fullName")} autoComplete="off" maxLength={200} />
        </Field>
        <Field label={labels.fatherName} name="fatherName" error={errorText("fatherName")}>
          <Input {...fieldProps("fatherName")} autoComplete="off" maxLength={150} />
        </Field>
        <Field label={labels.phone} name="phone" error={errorText("phone")} hint={s.mobileHint} required>
          <Input {...fieldProps("phone")} type="tel" inputMode="numeric" autoComplete="off" maxLength={16} placeholder="98765 43210" />
        </Field>
        <Field label={labels.address} name="address" error={errorText("address")}>
          <Textarea {...fieldProps("address")} rows={3} maxLength={400} />
        </Field>
      </section>

      <section hidden={step !== 2} className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4">
        <p className="text-xs text-[var(--ink-muted)]">{s.step2Hint}</p>
        <Field label={labels.alternateMobile} name="alternatePhone" error={errorText("alternatePhone")} hint={s.altHint}>
          <Input {...fieldProps("alternatePhone")} type="tel" inputMode="numeric" autoComplete="off" maxLength={16} placeholder="98765 43210" />
        </Field>
        <Field label={labels.email} name="email" error={errorText("email")} hint={s.emailHint}>
          <Input {...fieldProps("email")} type="email" autoComplete="off" maxLength={254} />
        </Field>
        <Field label={labels.joinDate} name="joinDate" error={errorText("joinDate")} required>
          <Input {...fieldProps("joinDate")} type="date" max={today} />
        </Field>
        <Field label={labels.status} name="status" error={errorText("status")}>
          <select
            {...fieldProps("status")}
            className="h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 text-base text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)]"
          >
            <option value="ACTIVE">{labels.active}</option>
            <option value="INACTIVE">{labels.inactive}</option>
          </select>
        </Field>
      </section>

      {/* Actions stay in reach on a phone: the main buttons share one row, Back/Cancel sits under them */}
      <div className="sticky bottom-0 z-10 -mx-4 space-y-1 border-t border-[var(--border-subtle)] bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:flex sm:items-center sm:gap-2 sm:space-y-0 sm:rounded-xl sm:border">
        <div className="order-2 sm:order-1">
          {step === 1 ? (
            <Link href="/members" className="block">
              <Button type="button" variant="ghost" className="min-h-[44px] w-full sm:w-auto">
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /> {s.cancel}
              </Button>
            </Link>
          ) : (
            <Button type="button" variant="ghost" className="min-h-[44px] w-full sm:w-auto" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /> {s.back}
            </Button>
          )}
        </div>
        <div className="order-1 grid grid-cols-2 gap-2 sm:order-2 sm:ms-auto sm:flex">
          {step === 1 ? (
            <Button type="button" variant="secondary" className="min-h-[44px] min-w-0" onClick={goNext} disabled={pending}>
              {s.next} <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Button>
          ) : null}
          <Button type="submit" className={cn("min-h-[44px] min-w-0", step === 2 && "col-span-2")} disabled={pending}>
            <Save className="h-4 w-4 shrink-0" aria-hidden="true" /> <span className="truncate">{pending ? s.saving : s.save}</span>
          </Button>
        </div>
      </div>
    </form>
  );
}
