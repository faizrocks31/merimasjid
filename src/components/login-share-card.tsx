"use client";

import { useState } from "react";
import { Copy, Check, MessageCircle } from "lucide-react";
import type { LoginShare } from "@/modules/members/login-share";

export type SendLabels = {
  sendPassword: string;
  sendTitle: string;
  sendBody: string;
  sendConfirm: string;
  sendDone: string;
  sendHint: string;
  sendWhatsapp: string;
  sendCopy: string;
  sendCopied: string;
  sendClose: string;
  sendUsername: string;
  sendPasswordLabel: string;
};

/**
 * A member's new login, shown once: username (mobile) and the system-made
 * password, a "Send on WhatsApp" button that opens the member's chat with the
 * message ready, and a copy button for the whole message.
 */
export function LoginShareCard({
  name,
  share,
  labels,
  onClose,
}: {
  name: string;
  share: LoginShare;
  labels: SendLabels;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(share.text);
    } catch {
      const area = document.createElement("textarea");
      area.value = share.text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-start shadow-xl">
        <h2 className="text-base font-semibold text-[var(--ink)]">{labels.sendDone.replaceAll("{name}", name)}</h2>
        <dl className="mt-4 space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[var(--ink-muted)]">{labels.sendUsername}</dt>
            <dd className="num font-semibold text-[var(--ink)]" dir="ltr">{share.mobile}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[var(--ink-muted)]">{labels.sendPasswordLabel}</dt>
            <dd className="num select-all font-mono text-base font-semibold tracking-wide text-[var(--ink)]" dir="ltr">{share.password}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-[var(--ink-muted)]">{labels.sendHint}</p>
        <div className="mt-4 flex flex-col gap-2">
          {share.whatsappUrl ? (
            <a
              href={share.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#1f8f4e] px-4 text-sm font-semibold text-white hover:opacity-95"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {labels.sendWhatsapp}
            </a>
          ) : null}
          <button
            type="button"
            onClick={copy}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface)]"
          >
            {copied ? <Check className="h-4 w-4 text-[var(--success)]" /> : <Copy className="h-4 w-4" />}
            {copied ? labels.sendCopied : labels.sendCopy}
          </button>
          <button type="button" onClick={onClose} className="h-10 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]">
            {labels.sendClose}
          </button>
        </div>
      </div>
    </div>
  );
}
