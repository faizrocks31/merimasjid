"use client";

import { Printer, Download, Share2, RotateCcw } from "lucide-react";
import { useRef, useTransition, useState } from "react";
import { recordReprintAction } from "@/modules/payments/actions";
import { Button } from "@/components/ui";

export function ReceiptActions({
  paymentId,
  receiptNo,
  donorName,
  amountText,
  whatsappText,
  canReprint,
  isDuplicateCopy,
  labels,
}: {
  paymentId: string;
  receiptNo: string;
  donorName: string;
  amountText: string;
  whatsappText: string;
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
    const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";

    // A PDF built on an earlier tap: share it now, while this tap still counts.
    if (readyFile.current && canShareFiles) {
      await shareFile(readyFile.current);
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
        await shareFile(file);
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

  async function shareFile(file: File) {
    try {
      await navigator.share({ files: [file], text: whatsappText });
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
      <Button type="button" size="sm" variant="secondary" onClick={share} disabled={sharing}>
        <Share2 className="h-4 w-4" /> {sharing ? labels.sharePreparing : labels.shareWhatsApp}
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
