"use client";

import { Printer, Download, Share2, RotateCcw, MessageCircle } from "lucide-react";
import { useRef, useTransition, useState } from "react";
import { recordReprintAction } from "@/modules/payments/actions";
import { Button } from "@/components/ui";

export function ReceiptActions({
  paymentId,
  receiptNo,
  donorName,
  amountText,
  whatsappText,
  memberPhone,
  canReprint,
  isDuplicateCopy,
  labels,
}: {
  paymentId: string;
  receiptNo: string;
  donorName: string;
  amountText: string;
  whatsappText: string;
  /** The member's current number for wa.me (e.g. 919876543210), when known. */
  memberPhone?: string | null;
  canReprint: boolean;
  /** True when this view already is a duplicate copy, so its PDF matches. */
  isDuplicateCopy: boolean;
  labels: Record<string, string>;
}) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const readyFile = useRef<File | null>(null);

  function print() {
    // The printable area is styled via @media print in globals.css.
    window.print();
  }

  /**
   * A reprint is recorded first, then opened as a marked DUPLICATE COPY view —
   * printing the same unmarked sheet again would make the two copies
   * indistinguishable on paper.
   */
  function reprint() {
    setNote(null);
    startTransition(async () => {
      await recordReprintAction(paymentId);
      window.open(`/receipts/${paymentId}?duplicate=1&print=1`, "_blank", "noopener,noreferrer");
    });
  }

  /**
   * Phones: the system share sheet carries the PDF and the message together
   * (WhatsApp's wa.me links cannot attach files). Elsewhere: download the PDF
   * and open WhatsApp with the message, so staff attach the file with 📎.
   */
  async function share() {
    if (sharing) return;
    setNote(null);
    // WhatsApp often drops the text when a file comes from the share sheet,
    // so the message is also copied (inside this tap) for pasting.
    const copied = copyMessage();
    const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";

    // A PDF built on an earlier tap: share it now, while this tap still counts.
    if (readyFile.current && canShareFiles) {
      await shareFile(readyFile.current, await copied);
      return;
    }

    setSharing(true);
    // Without file sharing, open WhatsApp's tab now, inside the tap, so the
    // popup is not blocked while the PDF is being built.
    const waWindow = canShareFiles ? null : window.open("about:blank", "_blank");
    try {
      const suffix = isDuplicateCopy ? "?duplicate=1" : "";
      const res = await fetch(`/api/receipts/${paymentId}/pdf${suffix}`);
      if (!res.ok) throw new Error(`PDF ${res.status}`);
      const blob = await res.blob();
      const filename = `receipt-${receiptNo}${isDuplicateCopy ? "-duplicate" : ""}.pdf`;
      const file = new File([blob], filename, { type: "application/pdf" });

      if (canShareFiles && navigator.canShare({ files: [file] })) {
        readyFile.current = file;
        await shareFile(file, await copied);
        return;
      }

      // Fallback: save the PDF and open WhatsApp with the message.
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);

      const waUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
      if (waWindow) waWindow.location.href = waUrl;
      else window.open(waUrl, "_blank", "noopener,noreferrer");
      setNote(labels.shareAttachNote);
    } catch (err) {
      console.error("[receipt-share]", err);
      waWindow?.close();
      setNote(labels.errorGeneric);
    } finally {
      setSharing(false);
    }
  }

  /** Copies the WhatsApp message; resolves true when it worked. */
  function copyMessage(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return Promise.resolve(false);
    return navigator.clipboard.writeText(whatsappText).then(
      () => true,
      () => false,
    );
  }

  async function shareFile(file: File, textCopied = false) {
    try {
      await navigator.share({ files: [file], text: whatsappText });
      if (textCopied) setNote(labels.shareTextCopied);
    } catch (err) {
      if (err instanceof DOMException) {
        // The person closed the share sheet: nothing to report.
        if (err.name === "AbortError") return;
        // The PDF took long enough that the browser no longer counts this as
        // a tap. The file is kept, so the next tap shares it straight away.
        if (err.name === "NotAllowedError") {
          setNote(labels.shareReady);
          return;
        }
      }
      console.error("[receipt-share]", err);
      setNote(labels.errorGeneric);
    }
  }

  /**
   * Opens the member's own WhatsApp chat (like the dues reminder on the
   * dashboard) with the receipt message, and saves the PDF so it can be
   * attached with 📎 — wa.me links cannot carry files.
   */
  function sendToMember() {
    if (!memberPhone) return;
    setNote(null);
    const suffix = isDuplicateCopy ? "?duplicate=1" : "";
    const a = document.createElement("a");
    a.href = `/api/receipts/${paymentId}/pdf${suffix}`;
    a.download = `receipt-${receiptNo}${isDuplicateCopy ? "-duplicate" : ""}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.open(`https://wa.me/${memberPhone}?text=${encodeURIComponent(whatsappText)}`, "_blank", "noopener,noreferrer");
    setNote(labels.shareAttachNote);
  }

  function downloadPdf() {
    setNote(null);
    const suffix = isDuplicateCopy ? "?duplicate=1" : "";
    window.open(`/api/receipts/${paymentId}/pdf${suffix}`, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" onClick={print}>
        <Printer className="h-4 w-4" /> {labels.print}
      </Button>
      <Button type="button" size="sm" variant="secondary" onClick={downloadPdf}>
        <Download className="h-4 w-4" /> {labels.downloadPdf}
      </Button>
      {/* One WhatsApp button. A registered member's chat opens on their current
          number (wa.me cannot carry the file, so the PDF is saved for 📎).
          Walk-in donors: the phone's share sheet with the PDF attached. */}
      <Button
        type="button"
        size="sm"
        onClick={memberPhone ? sendToMember : share}
        disabled={sharing}
        className="border-[#25D366] bg-[#25D366] text-white hover:bg-[#1ebe5a]"
        title={memberPhone ? `+${memberPhone}` : undefined}
      >
        {memberPhone ? <MessageCircle className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
        {sharing ? labels.sharePreparing : labels.shareWhatsApp}
        {memberPhone ? <span className="num text-xs opacity-90">+{memberPhone.slice(0, -10)} {memberPhone.slice(-10)}</span> : null}
      </Button>
      {canReprint ? (
        <Button
          type="button"
          size="sm"
          variant="gold"
          disabled={pending}
          onClick={reprint}
          title={labels.duplicate}
        >
          <RotateCcw className="h-4 w-4" /> {labels.reprint}
        </Button>
      ) : null}
      <span className="sr-only">{`${receiptNo} ${donorName} ${amountText}`}</span>
      {note ? <span className="text-[11px] text-[var(--ink-muted)]">{note}</span> : null}
    </div>
  );
}
