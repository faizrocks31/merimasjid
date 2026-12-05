"use client";

import { useTransition, type FormEvent, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** A native select: it posts its value with the form and works on every phone. */
export function NativeSelect({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-11 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 text-base text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-soft)] aria-[invalid=true]:border-[var(--danger)]",
        className,
      )}
      {...props}
    />
  );
}

/** Label, control, then either the error (red) or the hint (grey) under it. */
export function FormField({
  label,
  htmlFor,
  hint,
  error,
  optional,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  optional?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-[var(--ink)]">
        {label}
        {optional ? <span className="ms-1 font-normal text-[var(--ink-muted)]">({optional})</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="mt-1 text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-[var(--ink-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

export function FormAlert({ text }: { text?: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="rounded-lg border border-[#f0cfcf] bg-[var(--danger-soft)] px-3 py-2 text-sm font-medium text-[var(--danger)]">
      {text}
    </p>
  );
}

export function StepIndicator({ step, labels }: { step: 1 | 2; labels: [string, string] }) {
  return (
    <ol className="mb-5 grid grid-cols-2 gap-2 text-sm">
      {labels.map((label, i) => (
        <li
          key={label}
          aria-current={i + 1 === step ? "step" : undefined}
          className={cn(
            "rounded-lg border-b-4 px-1 pb-2 font-medium",
            i + 1 === step ? "border-[var(--brand)] text-[var(--ink)]" : i + 1 < step ? "border-[var(--success)] text-[var(--success)]" : "border-[var(--border-subtle)] text-[var(--ink-muted)]",
          )}
        >
          {label}
        </li>
      ))}
    </ol>
  );
}

export function toSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** "Madina Jama Masjid" → "MJM"; one word → its first 4 letters. */
export function toPrefix(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 4);
  return words.map((w) => w[0]).join("").slice(0, 8);
}

/**
 * Submits through the action without React's automatic form reset, so a form
 * that comes back with an error keeps everything the admin typed.
 */
export function useKeepValuesSubmit(dispatch: (fd: FormData) => void) {
  const [, startTransition] = useTransition();
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };
}
