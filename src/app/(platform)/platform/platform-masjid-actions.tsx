"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PauseCircle, PlayCircle, Snowflake, Sun } from "lucide-react";
import { setMasjidStatusAction, type MasjidActionState } from "@/modules/platform/actions";
import { cn } from "@/lib/cn";
import type { MASJID_ACTION_KEYS } from "@/i18n/platform";

export type MasjidActionLabels = Record<(typeof MASJID_ACTION_KEYS)[number], string>;

type Kind = "suspend" | "activate" | "freeze" | "unfreeze";

interface MasjidActionsProps {
  masjidId: string;
  name: string;
  status: string;
  labels: MasjidActionLabels;
  className?: string;
}

/**
 * Suspend / Activate and Freeze / Unfreeze, each behind a confirmation that
 * names the masjid. Nothing here deletes anything. A masjid that an older
 * version marked deleted offers nothing.
 */
export function MasjidActions({ masjidId, name, status, labels, className }: MasjidActionsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (status === "DELETED") return null;

  const fill = (text: string) => text.replaceAll("{name}", name);

  function errorText(res: MasjidActionState): string {
    const code = res?.code as keyof MasjidActionLabels | undefined;
    return (code && labels[code]) || res?.error || labels.errGeneric;
  }

  function run(kind: Kind) {
    setError(null);
    const fd = new FormData();
    fd.set("masjidId", masjidId);
    fd.set("action", kind);
    startTransition(async () => {
      const res = await setMasjidStatusAction(fd);
      if (res?.error) {
        setError(errorText(res));
        return;
      }
      setAsking(null);
      const doneText = {
        suspend: labels.doneSuspended,
        activate: labels.doneActivated,
        freeze: labels.doneFrozen,
        unfreeze: labels.doneUnfrozen,
      }[kind];
      setDone(fill(doneText));
      router.refresh();
    });
  }

  const btn =
    "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors disabled:opacity-50";

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {status === "ACTIVE" || status === "FROZEN" ? (
        <button type="button" onClick={() => setAsking("suspend")} disabled={pending} className={cn(btn, "border-[#efdcb8] bg-[var(--warning-soft)] text-[var(--warning)] hover:opacity-90")}>
          <PauseCircle className="h-4 w-4" aria-hidden="true" />
          {labels.suspend}
        </button>
      ) : (
        <button type="button" onClick={() => setAsking("activate")} disabled={pending} className={cn(btn, "border-[#cfe6da] bg-[var(--success-soft)] text-[var(--success)] hover:opacity-90")}>
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
          {labels.activate}
        </button>
      )}

      {status === "FROZEN" ? (
        <button type="button" onClick={() => setAsking("unfreeze")} disabled={pending} className={cn(btn, "border-[#c9dcef] bg-[#eaf2fb] text-[#255a8f] hover:opacity-90")}>
          <Sun className="h-4 w-4" aria-hidden="true" />
          {labels.unfreeze}
        </button>
      ) : (
        <button type="button" onClick={() => setAsking("freeze")} disabled={pending} className={cn(btn, "border-[#c9dcef] bg-white text-[#255a8f] hover:bg-[#eaf2fb]")}>
          <Snowflake className="h-4 w-4" aria-hidden="true" />
          {labels.freeze}
        </button>
      )}

      {done ? <Toast text={done} onGone={() => setDone(null)} /> : null}

      {asking ? (
        <ConfirmDialog
          title={fill(
            {
              suspend: labels.confirmSuspendTitle,
              activate: labels.confirmActivateTitle,
              freeze: labels.confirmFreezeTitle,
              unfreeze: labels.confirmUnfreezeTitle,
            }[asking],
          )}
          body={
            {
              suspend: labels.confirmSuspendBody,
              activate: labels.confirmActivateBody,
              freeze: labels.confirmFreezeBody,
              unfreeze: labels.confirmUnfreezeBody,
            }[asking]
          }
          confirmLabel={
            pending
              ? labels.loading
              : {
                  suspend: labels.confirmYesSuspend,
                  activate: labels.confirmYesActivate,
                  freeze: labels.confirmYesFreeze,
                  unfreeze: labels.confirmYesUnfreeze,
                }[asking]
          }
          cancelLabel={labels.cancel}
          tone={asking === "suspend" ? "danger" : "brand"}
          pending={pending}
          error={error}
          onConfirm={() => run(asking)}
          onCancel={() => {
            setAsking(null);
            setError(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: "danger" | "brand";
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel, pending]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={() => !pending && onCancel()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="masjid-confirm-title"
        className="w-full max-w-md rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-start shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="masjid-confirm-title" className="text-lg font-semibold text-[var(--ink)]">
          {title}
        </h2>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">{body}</p>
        {error ? (
          <p role="alert" className="mt-3 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="h-11 rounded-lg border border-[var(--border-subtle)] bg-white px-4 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className={cn(
              "h-11 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60",
              tone === "danger" ? "bg-[var(--danger)]" : "bg-[var(--brand)]",
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function Toast({ text, onGone }: { text: string; onGone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onGone, 3500);
    return () => clearTimeout(id);
  }, [onGone]);
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-sm rounded-lg bg-[var(--ink)] px-4 py-3 text-center text-sm text-white shadow-lg lg:bottom-6"
    >
      {text}
    </div>
  );
}
