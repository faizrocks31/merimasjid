"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { resetMemberPasswordAction } from "@/modules/members/actions";
import { resetMasjidAdminPasswordAction } from "@/modules/platform/actions";
import { cn } from "@/lib/cn";

export type ResetLabels = {
  resetPassword: string;
  resetTitle: string;
  resetBody: string;
  resetConfirm: string;
  resetCancel: string;
  errGeneric: string;
};

type Target =
  | { kind: "member"; memberId: string }
  | { kind: "admin"; masjidId: string; userId: string };

/**
 * "Reset password" behind a confirmation that names the person. The password
 * becomes their mobile number again and they must create a new one at the next
 * sign-in. Nothing here shows or logs a password.
 */
export function ResetPasswordButton({
  target,
  name,
  labels,
  className,
}: {
  target: Target;
  name: string;
  labels: ResetLabels;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  function run() {
    startTransition(async () => {
      let res: { ok?: boolean; message?: string; error?: string } | undefined;
      try {
        if (target.kind === "member") {
          res = await resetMemberPasswordAction(target.memberId);
        } else {
          const fd = new FormData();
          fd.set("masjidId", target.masjidId);
          fd.set("userId", target.userId);
          res = await resetMasjidAdminPasswordAction(fd);
        }
      } catch {
        res = { error: labels.errGeneric };
      }
      setAsking(false);
      if (res?.ok) {
        setMessage({ tone: "ok", text: res.message ?? "" });
        router.refresh();
      } else {
        setMessage({ tone: "error", text: res?.error ?? labels.errGeneric });
      }
    });
  }

  return (
    <div className={cn("inline-flex flex-col items-end gap-1", className)}>
      <button
        type="button"
        onClick={() => {
          setMessage(null);
          setAsking(true);
        }}
        disabled={pending}
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface)] disabled:opacity-50"
      >
        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
        {labels.resetPassword}
      </button>
      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={cn("max-w-64 text-end text-[11px]", message.tone === "error" ? "text-[var(--danger)]" : "text-[var(--success)]")}
        >
          {message.text}
        </p>
      ) : null}

      {asking ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-start shadow-xl">
            <h2 className="text-base font-semibold text-[var(--ink)]">{labels.resetTitle.replaceAll("{name}", name)}</h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">{labels.resetBody}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAsking(false)}
                disabled={pending}
                className="h-10 rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--ink)]"
              >
                {labels.resetCancel}
              </button>
              <button
                type="button"
                onClick={run}
                disabled={pending}
                className="h-10 rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {labels.resetConfirm}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
