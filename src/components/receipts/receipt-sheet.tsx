"use client";

import { useEffect, useRef, useState } from "react";
import type { ReceiptView } from "@/modules/receipts/view";
import { PAYMENT_MODE_LABELS } from "@/lib/constants";
import { RECEIPT_LOGO_PATH, RECEIPT_FOOTER_TEXT, FLOURISH_SVG_PATH } from "@/components/receipts/receipt-branding";

/** The receipt sheet. A5 Portrait (148mm x 210mm), Mint Green design. */
export function ReceiptSheet({ view, taxNote }: { view: ReceiptView; taxNote: string }) {
  const isCancelled = view.status === "REVERSED";
  const isDuplicate = view.isDuplicate;

  // Format amount digits (without ₹ symbol)
  const amountDigits = view.amountText?.replace("₹", "").replace(/,/g, "").trim() || "—";

  // Category/purpose
  const categoryName = view.categoryText;

  // Payment mode in Hindi
  const modeMap: Record<string, string> = {
    CASH: "कैश",
    UPI: "यूपीआई",
    BANK_TRANSFER: "बैंक ट्रांसफर",
    OTHER: "अन्य",
  };

  // view.mode holds the display label ("Cash"), not the enum key ("CASH").
  const isSelectedMode = (mode: string) =>
    view.mode === mode || view.mode === (PAYMENT_MODE_LABELS[mode] ?? mode);

  // Registered members: "Name (MAS-003)"; walk-in donors: name only.
  const donorLabel = view.memberNo
    ? `${view.donorName || "—"} (${view.memberNo})`
    : view.donorName || "—";

  // Collector
  const collector = view.collector || "—";

  // Footer text
  const footerText = RECEIPT_FOOTER_TEXT;

  // The sheet is a fixed A5 width (148mm ≈ 559px). On phones that is wider than
  // the screen, so shrink the whole sheet to fit the available width (same look,
  // just smaller). Print/PDF is unaffected: globals.css resets zoom in @media print.
  const fitRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  useEffect(() => {
    const el = fitRef.current;
    if (!el) return;
    const SHEET_WIDTH_PX = (148 * 96) / 25.4;
    const update = () => setFitScale(Math.min(1, el.clientWidth / SHEET_WIDTH_PX));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={fitRef} className="relative w-full" style={{ maxWidth: '100%' }}>
      <article
        className="print-sheet receipt-fit relative mx-auto rounded-[24px] border-2 border-[var(--brand-primary)] bg-[var(--receipt-cream)] p-[15mm_12mm] shadow-sm"
        aria-label={`Receipt ${view.receiptNo}`}
        style={{
          width: '148mm',
          height: '210mm',
          minWidth: '148mm',
          boxSizing: 'border-box',
          flexShrink: 0,
          ...(fitScale < 1 ? { zoom: fitScale } : {}),
        }}
      >
      {/* Watermark */}
      <div className="watermark absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden rounded-[20px]">
        <svg viewBox="0 0 100 100" fill="#E3F3EA" width="60%" height="60%" style={{opacity: 0.08}}>
          <path d="M50 4 L60 35 L95 35 L68 55 L78 90 L50 70 L22 90 L32 55 L5 35 L40 35 Z" />
        </svg>
      </div>

      {/* Status watermark (Duplicate/Cancelled) */}
      {(isDuplicate || isCancelled) && (
        <div className="status-watermark absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden rounded-[20px]">
          <span style={{
            transform: 'rotate(-18deg)',
            fontSize: '48px',
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: '0.2em',
            color: 'rgba(0, 0, 0, 0.045)',
            whiteSpace: 'nowrap',
          }}>
            {isCancelled ? "रद्द" : "नकल"}
          </span>
        </div>
      )}

      {/* Double border */}
      <div className="double-border-outer absolute inset-0 border border-[var(--brand-primary)] rounded-[22px] pointer-events-none" />
      <div className="double-border-inner absolute inset-[3px] border border-[var(--gold-accent)] rounded-[20px] pointer-events-none" />

      {/* Header band */}
      <div className="header-band relative -mx-[12px] mb-5 flex min-h-[120px] flex-col justify-center px-[68px] py-[20px] rounded-t-[22px] bg-[var(--brand-hero)] border-b-2 border-[var(--brand-primary)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={RECEIPT_LOGO_PATH} alt="" className="logo absolute top-1/2 -translate-y-1/2 left-[10px] h-[52px] w-auto" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={RECEIPT_LOGO_PATH} alt="" className="logo absolute top-1/2 -translate-y-1/2 right-[10px] h-[52px] w-auto" />
        <h1 className="text-white font-poppins font-bold text-[26px] text-center leading-[1.2]">
          {view.masjid.name}
        </h1>
        {(view.masjid.address || view.masjid.phone) && (
          <div className="mt-2 font-poppins font-medium text-[10.5px] uppercase tracking-[0.06em] text-[var(--gold-accent)] text-center">
            {view.masjid.address}{view.masjid.address && view.masjid.phone ? "  |  " : ""}{view.masjid.phone}
          </div>
        )}
      </div>

      {/* Receipt no. | title | date, on one line below the header */}
      <div className="receipt-info flex items-center justify-between gap-2 whitespace-nowrap font-poppins text-[12px] mb-5">
        <div><span className="font-bold text-[var(--brand-primary)]">रसीद संख्या:</span> <span className="font-semibold text-[var(--ink-primary)]">{view.receiptNo}</span></div>
        <span className="ribbon inline-block px-[18px] py-[3px] rounded-full bg-[var(--gold-accent)] text-black font-bold text-[16px]">रसीद</span>
        <div><span className="font-bold text-[var(--brand-primary)]">दिनांक:</span> <span className="font-semibold text-[var(--ink-primary)]">{view.paymentDate}</span></div>
      </div>

      {/* Fields: each value beside its heading */}
      <div className="fields flex flex-col gap-4">
        <div className="field flex items-baseline gap-2">
          <span className="field-label flex-none whitespace-nowrap font-poppins font-bold text-[15px] text-[var(--brand-primary)]">मोहतरम जनाब:</span>
          <div className="field-value-line flex-1 min-w-0 border-b-2 border-dotted border-[var(--brand-primary)] px-1">
            <span className="field-value font-poppins font-semibold text-[14px] text-[var(--ink-primary)]">{donorLabel}</span>
          </div>
        </div>
        <div className="field flex items-baseline gap-2">
          <span className="field-label flex-none whitespace-nowrap font-poppins font-bold text-[15px] text-[var(--brand-primary)]">रुपये शब्दों में:</span>
          <div className="field-value-line flex-1 min-w-0 border-b-2 border-dotted border-[var(--brand-primary)] px-1">
            <span className="field-value font-poppins font-normal text-[14px] text-[var(--ink-primary)]">{view.amountWords}</span>
          </div>
        </div>
        <div className="field flex items-baseline gap-2">
          <span className="field-label flex-none whitespace-nowrap font-poppins font-bold text-[15px] text-[var(--brand-primary)]">आवंटन श्रेणी:</span>
          <div className="field-value-line flex-1 min-w-0 border-b-2 border-dotted border-[var(--brand-primary)] px-1">
            <span className="field-value font-poppins font-semibold text-[14px] text-[var(--ink-primary)]">{categoryName}</span>
          </div>
        </div>
        <div className="field flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="field-label flex-none whitespace-nowrap font-poppins font-bold text-[15px] text-[var(--brand-primary)]">भुगतान का तरीका:</span>
          <div className="payment-modes flex flex-wrap gap-x-4 gap-y-1">
            {["CASH", "UPI", "BANK_TRANSFER", "OTHER"].map((mode) => (
              <label key={mode} className="payment-mode-item flex items-center gap-2">
                <input type="checkbox" disabled checked={isSelectedMode(mode)} className="w-4 h-4 accent-[var(--brand-primary)]" />
                <span className="font-poppins text-[13px] text-[var(--ink-primary)]">{modeMap[mode] || mode}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Amount & Receiver */}
      <div className="amount-receiver flex flex-col sm:flex-row gap-4 mt-6">
        <div className="amount-box flex-1 relative border-2 border-[var(--brand-primary)] rounded-[12px] bg-white p-5 min-h-[90px] flex flex-col items-center justify-center">
          <div className="absolute inset-[2px] border border-[var(--gold-accent)] rounded-[8px] pointer-events-none" />
          <p className="amount-label font-poppins font-semibold text-[12px] uppercase tracking-[0.1em] text-[var(--ink-muted-new)] mb-1">प्राप्त राशि</p>
          <p className="amount-value font-poppins font-bold text-[28px] text-[var(--gold-accent)]">रु. {amountDigits}/-</p>
          <p className="amount-words font-poppins font-normal text-[13px] text-[var(--ink-primary)] mt-2 text-center leading-[1.4]">{view.amountWords}</p>
        </div>
        <div className="receiver-box flex-1 flex flex-col items-end justify-center text-right">
          <p className="receiver-name font-poppins text-[13px] text-[var(--ink-primary)]">प्राप्तकर्ता: <strong>{collector}</strong></p>
          <div className="signature-line w-full border-t border-[var(--ink-muted)] pt-2 mt-2">
            <p className="signature-text font-poppins font-medium text-[12px] text-[var(--ink-muted)]">अधिकृत हस्ताक्षर</p>
          </div>
        </div>
      </div>

      {/* Footer band */}
      <div className="footer-band mx-[-12px] mt-5 mb-[-12px] -ml-[12px] -mr-[12px] px-[12px] py-[12px] rounded-b-[22px] bg-[var(--brand-hero)] border-t-2 border-[var(--brand-primary)] flex items-center justify-center gap-3">
        <svg viewBox="0 0 42 16" fill="none" stroke="#c9a227" strokeWidth="1.4" strokeLinecap="round" className="h-4 w-10 flex-none"><path d={FLOURISH_SVG_PATH} /></svg>
        <p className="text-[var(--gold-accent)] text-center font-poppins font-semibold text-[14px] leading-[1.5]">{footerText}</p>
        <svg viewBox="0 0 42 16" fill="none" stroke="#c9a227" strokeWidth="1.4" strokeLinecap="round" className="h-4 w-10 flex-none -scale-x-100"><path d={FLOURISH_SVG_PATH} /></svg>
      </div>
    </article>
    </div>
  );
}