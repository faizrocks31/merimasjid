"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { resetMemberPasswordAction } from "@/modules/members/actions";
import { resetMasjidAdminPasswordAction } from "@/modules/platform/actions";
import { cn } from "@/lib/cn";
import { LoginShareCard, type SendLabels } from "@/components/login-share-card";
import type { LoginShare } from "@/modules/members/login-share";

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
 * "Reset password" behind a confirmation that names the person.
 *  - Masjid admin (platform screen): the password becomes their mobile number
 *    again. Nothing is shown.
 *  - Member ("Send password", with `sendLabels`): the system makes a new
 *    password for this member only and shows it once, with a WhatsApp button
 *    and a copy button. It is never stored readable or logged.
 * Either way they must create their own password at the next sign-in.
 */
export function ResetPasswordButton({
  target,
  name,
  labels,
  sendLabels,
  className,
}: {
  target: Target;
  name: string;
  labels: ResetLabels;
  sendLabels?: SendLabels;
  className?: string;
}) {
  const [share, setShare] = useState<LoginShare | null>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  function run() {
    startTransition(async () => {
      let res: { ok?: boolean; message?: string; error?: string; share?: LoginShare } | undefined;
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
      if (res?.ok && res.share && sendLabels) {
        setShare(res.share);
      } else if (res?.ok) {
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
        className="inline-flex h-10 items-center sm:h-8 gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface)] disabled:opacity-50"
      >
        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
        {sendLabels?.sendPassword ?? labels.resetPassword}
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
            <h2 className="text-base font-semibold text-[var(--ink)]">{(sendLabels?.sendTitle ?? labels.resetTitle).replaceAll("{name}", name)}</h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">{sendLabels?.sendBody ?? labels.resetBody}</p>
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
                {sendLabels?.sendConfirm ?? labels.resetConfirm}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {share && sendLabels ? (
        <LoginShareCard
          name={name}
          share={share}
          labels={sendLabels}
          onClose={() => {
            setShare(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
