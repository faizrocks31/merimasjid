import type { Browser } from "playwright-core";
import type { ReceiptView } from "@/modules/receipts/view";
import { PAYMENT_MODE_LABELS } from "@/lib/constants";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Why Chromium: the receipt is mostly Hindi. Devanagari needs real OpenType
 * shaping (conjuncts such as स्ज/द्द, the pre-base ि matra, mark positioning).
 * pdf-lib cannot do that, so its output is garbled. Chromium shapes text with
 * HarfBuzz, so the PDF matches what the browser shows.
 *
 * On Vercel (and any AWS Lambda style runtime) there is no system browser, so
 * we use @sparticuz/chromium, a Chromium build packaged for serverless. Locally
 * we use the browser installed by Playwright (`npx playwright install chromium`)
 * or the one at CHROMIUM_EXECUTABLE_PATH.
 */
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

async function launchBrowser(): Promise<Browser> {
  // Imported lazily: if anything about the browser package is broken in a
  // deployment, only this call fails and the route can fall back to pdf-lib,
  // instead of the whole route module failing to load.
  const { chromium } = await import("playwright-core");
  if (IS_SERVERLESS) {
    const sparticuz = (await import("@sparticuz/chromium")).default;
    return chromium.launch({
      executablePath: await sparticuz.executablePath(),
      args: sparticuz.args,
      headless: true,
    });
  }
  return chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--font-render-hinting=medium"],
    headless: true,
  });
}

// view.mode holds the display label ("Cash"), not the enum key ("CASH").
function isSelectedMode(viewMode: string, mode: string): boolean {
  return viewMode === mode || viewMode === (PAYMENT_MODE_LABELS[mode] ?? mode);
}

// Serverless Chromium ships with almost no system fonts, so every font the
// receipt uses is embedded. Poppins covers Latin, Devanagari and ₹; Noto Sans
// Devanagari is the fallback for any glyph Poppins lacks.
const FONT_FILES = [
  { family: "Poppins", file: "Poppins-Regular.ttf", weight: 400 },
  { family: "Poppins", file: "Poppins-Medium.ttf", weight: 500 },
  { family: "Poppins", file: "Poppins-SemiBold.ttf", weight: 600 },
  { family: "Poppins", file: "Poppins-Bold.ttf", weight: 700 },
  { family: "Noto Sans Devanagari", file: "NotoSansDevanagari-Regular.ttf", weight: 400 },
  { family: "Noto Sans Devanagari", file: "NotoSansDevanagari-Bold.ttf", weight: 700 },
] as const;

let fontFaceCssCache: string | null = null;

async function getFontFaces(): Promise<string> {
  if (fontFaceCssCache) return fontFaceCssCache;
  const fontDir = path.join(process.cwd(), "public", "fonts");
  const faces = await Promise.all(
    FONT_FILES.map(async (font) => {
      try {
        const base64 = (await readFile(path.join(fontDir, font.file))).toString("base64");
        return `@font-face {
          font-family: "${font.family}";
          font-weight: ${font.weight};
          font-style: normal;
          src: url(data:font/ttf;base64,${base64}) format("truetype");
        }`;
      } catch {
        console.warn(`[receipt-pdf] Font file not found: ${font.file}`);
        return "";
      }
    }),
  );
  fontFaceCssCache = faces.join("\n");
  return fontFaceCssCache;
}

/**
 * Generate receipt PDF using Playwright/Chromium
 * Renders the HTML template and prints to PDF with A5 portrait size (148mm x 210mm)
 */
export async function renderReceiptPdfChromium(view: ReceiptView, taxNote: string): Promise<Uint8Array> {
  // A fresh browser per request. Serverless Chromium runs with
  // --single-process, so a browser kept warm between requests dies when its
  // page closes and the next request would fail. Launching is quick once the
  // binary has been unpacked to /tmp on the first (cold) request.
  const browser = await launchBrowser();

  try {
    const page = await browser.newPage();

    // Get font face CSS
    const fontFaceCss = await getFontFaces();

    // Build HTML content
    const html = buildReceiptHtml(view, taxNote, fontFaceCss);

    // Set content and wait for fonts to load
    // Everything is inline (fonts are data: URLs), so "load" is enough; then
    // wait for the web fonts so text is never printed in a fallback face.
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    // Generate PDF with A5 portrait (148mm x 210mm)
    const pdfBuffer = await page.pdf({
      format: "A5",
      landscape: false,
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      preferCSSPageSize: true,
    });

    return new Uint8Array(pdfBuffer);
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/**
 * Build complete HTML document with embedded styles
 */
function buildReceiptHtml(view: ReceiptView, taxNote: string, fontFaceCss: string): string {
  const isCancelled = view.status === "REVERSED";
  const isDuplicate = view.isDuplicate;

  // Get masjid details
  const masjidName = view.masjid.name;
  const masjidAddress = view.masjid.address || "";
  const masjidPhone = view.masjid.phone || "";

  // Get amount in words (Hindi)
  const amountWords = view.amountWords || "—";

  // Category/purpose
  const categoryName = view.purposes.map(p => p.name).join(", ") || "—";

  // Payment mode in Hindi
  const modeMap: Record<string, string> = {
    CASH: "कैश",
    UPI: "यूपीआई",
    BANK_TRANSFER: "बैंक ट्रांसफर",
    OTHER: "अन्य",
  };

  // Collector
  const collector = view.collector || "—";

  // Footer text
  const footerText = view.footer || taxNote;

  // Amount in digits (without ₹ symbol)
  const amountDigits = view.amountText?.replace("₹", "").replace(/,/g, "").trim() || "—";

  const escapedMasjidName = escapeHtml(masjidName);
  const escapedMasjidAddress = escapeHtml(masjidAddress);
  const escapedMasjidPhone = escapeHtml(masjidPhone);
  const escapedReceiptNo = escapeHtml(view.receiptNo);
  const escapedPaymentDate = escapeHtml(view.paymentDate);
  const escapedDonorName = escapeHtml(view.donorName || "—");
  const escapedAmountWords = escapeHtml(amountWords);
  const escapedCategoryName = escapeHtml(categoryName);
  const escapedAmountDigits = escapeHtml(amountDigits);
  const escapedCollector = escapeHtml(collector);
  const escapedFooterText = escapeHtml(footerText);

  const paymentModesHtml = ["CASH","UPI","BANK_TRANSFER","OTHER"].map(mode =>
    '<label class="payment-mode-item"><input type="checkbox" ' + (isSelectedMode(view.mode, mode)?"checked":"") + ' disabled /><span>' + escapeHtml(modeMap[mode]||mode) + '</span></label>'
  ).join("");

  const statusWatermarkHtml = (isDuplicate || isCancelled)
    ? '<div class="status-watermark"><span>' + (isCancelled ? "रद्द" : "नकल") + '</span></div>'
    : "";

  const metaHtml = (masjidAddress || masjidPhone)
    ? '<div class="meta">' + escapedMasjidAddress + (masjidAddress && masjidPhone ? "  |  " : "") + escapedMasjidPhone + '</div>'
    : "";

  const htmlParts = [
    '<!DOCTYPE html>',
    '<html lang="hi">',
    '<head>',
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '  <title>रसीद ' + escapedReceiptNo + '</title>',
    '  <style>',
    fontFaceCss,
    '',
    '    :root {',
    '      --brand-primary: #0b5d3b;',
    '      --brand-hero: #0b3d2a;',
    '      --brand-soft: #e6efe9;',
    '      --gold-accent: #c9a227;',
    '      --gold-text: #6a5a10;',
    '      --receipt-cream: #fbf8ee;',
    '      --surface-card: #ffffff;',
    '      --ink-primary: #13261c;',
    '      --ink-muted-new: #4e6055;',
    '      --ink-muted: #5c6b62;',
    '      --border-tile: #e1e8df;',
    '      --border-subtle: #e3e1d8;',
    '    }',
    '',
    '    * {',
    '      box-sizing: border-box;',
    '      margin: 0;',
    '      padding: 0;',
    '    }',
    '',
    '    @page {',
    '      size: 148mm 210mm;',
    '      margin: 0;',
    '    }',
    '',
    '    html, body {',
    '      height: 100%;',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-size: 12px;',
    '      line-height: 1.5;',
    '      color: var(--ink-primary);',
    '      background: var(--receipt-cream);',
    '      -webkit-font-smoothing: antialiased;',
    '      -moz-osx-font-smoothing: grayscale;',
    '      text-rendering: optimizeLegibility;',
    '    }',
    '',
    '    [lang="hi"], [lang="hi"] * {',
    '      letter-spacing: normal !important;',
    '    }',
    '',
    '    .print-sheet {',
    '      width: 148mm;',
    '      height: 210mm;',
    '      max-width: 148mm;',
    '      max-height: 210mm;',
    '      border: 2px solid var(--brand-primary);',
    '      border-radius: 24px;',
    '      background: var(--receipt-cream);',
    '      padding: 15mm 12mm;',
    '      position: relative;',
    '      overflow: hidden;',
    '    }',
    '',
    '    .watermark {',
    '      position: absolute;',
    '      inset: 0;',
    '      display: flex;',
    '      align-items: center;',
    '      justify-content: center;',
    '      pointer-events: none;',
    '      border-radius: 20px;',
    '      overflow: hidden;',
    '    }',
    '    .watermark svg {',
    '      width: 60%;',
    '      height: 60%;',
    '      opacity: 0.08;',
    '    }',
    '',
    '    .status-watermark {',
    '      position: absolute;',
    '      inset: 0;',
    '      display: flex;',
    '      align-items: center;',
    '      justify-content: center;',
    '      pointer-events: none;',
    '      border-radius: 20px;',
    '      overflow: hidden;',
    '    }',
    '    .status-watermark span {',
    '      transform: rotate(-18deg);',
    '      font-size: 48px;',
    '      font-weight: bold;',
    '      text-transform: uppercase;',
    '      letter-spacing: 0.2em;',
    '      color: rgba(0, 0, 0, 0.045);',
    '      white-space: nowrap;',
    '    }',
    '',
    '    .double-border-outer {',
    '      position: absolute;',
    '      inset: 0;',
    '      border: 1px solid var(--brand-primary);',
    '      border-radius: 22px;',
    '      pointer-events: none;',
    '    }',
    '    .double-border-inner {',
    '      position: absolute;',
    '      inset: 3px;',
    '      border: 1px solid var(--gold-accent);',
    '      border-radius: 20px;',
    '      pointer-events: none;',
    '    }',
    '',
    '    .header-band {',
    '      position: relative;',
    '      margin: -12px -12px 20px -12px;',
    '      padding: 16px 12px;',
    '      border-radius: 22px 22px 0 0;',
    '      background: var(--brand-hero);',
    '      border-bottom: 2px solid var(--brand-primary);',
    '    }',
    '    .header-band .corner-icon {',
    '      position: absolute;',
    '      top: 50%;',
    '      transform: translateY(-50%);',
    '      color: var(--gold-accent);',
    '    }',
    '    .header-band .corner-icon.left { left: 12px; }',
    '    .header-band .corner-icon.right { right: 12px; }',
    '    .header-band .corner-icon svg { width: 32px; height: 32px; }',
    '    .header-band h1 {',
    '      color: white;',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 700;',
    '      font-size: 38px;',
    '      text-align: center;',
    '      line-height: 1.2;',
    '    }',
    '    .header-band .meta {',
    '      margin-top: 8px;',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 500;',
    '      font-size: 12px;',
    '      text-transform: uppercase;',
    '      letter-spacing: 0.1em;',
    '      color: var(--gold-accent);',
    '      text-align: center;',
    '    }',
    '',
    '    .header-band .receipt-info {',
    '      display: flex;',
    '      justify-content: space-between;',
    '      margin-top: 16px;',
    '      padding: 0 8px;',
    '    }',
    '    .header-band .receipt-info .info-item {',
    '      display: flex;',
    '      flex-direction: column;',
    '    }',
    '    .header-band .receipt-info label {',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 700;',
    '      font-size: 12px;',
    '      color: var(--gold-accent);',
    '      text-transform: uppercase;',
    '      letter-spacing: 0.05em;',
    '      margin-bottom: 4px;',
    '    }',
    '    .header-band .receipt-info .value {',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 500;',
    '      font-size: 16px;',
    '      color: white;',
    '    }',
    '',
    '    .ribbon {',
    '      display: flex;',
    '      justify-content: center;',
    '      margin-bottom: 24px;',
    '    }',
    '    .ribbon span {',
    '      display: inline-block;',
    '      padding: 8px 32px;',
    '      border-radius: 9999px;',
    '      background: var(--gold-accent);',
    '      color: black;',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 700;',
    '      font-size: 19px;',
    '      letter-spacing: 0.05em;',
    '      white-space: nowrap;',
    '    }',
    '',
    '    .fields { display: flex; flex-direction: column; gap: 16px; }',
    '    .field-row { display: flex; flex-direction: column; gap: 12px; }',
    '    @media (min-width: 400px) { .field-row { flex-direction: row; } }',
    '    .field { flex: 1; display: flex; align-items: baseline; gap: 12px; }',
    '    .field-content { flex: 1; }',
    '    .field-label {',
    '      display: block;',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 700;',
    '      font-size: 15px;',
    '      color: var(--brand-primary);',
    '      margin-bottom: 4px;',
    '    }',
    '    .field-value-line {',
    '      border-bottom: 2px dotted var(--brand-primary);',
    '      min-height: 28px;',
    '      display: flex;',
    '      align-items: flex-end;',
    '    }',
    '    .field-value {',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 500;',
    '      font-size: 14px;',
    '      color: var(--ink-primary);',
    '    }',
    '    .field-value-strong { font-weight: 600; }',
    '    .field-value-text { font-weight: 400; }',
    '',
    '    .payment-modes { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 4px; }',
    '    .payment-mode-item { display: flex; align-items: center; gap: 6px; }',
    '    .payment-mode-item input { width: 16px; height: 16px; accent-color: var(--brand-primary); }',
    '    .payment-mode-item span { font-family: "Poppins", "Noto Sans Devanagari", sans-serif; font-size: 12px; color: var(--ink-primary); }',
    '',
    '    .amount-receiver { display: flex; flex-direction: column; gap: 16px; margin-top: 24px; }',
    '    @media (min-width: 400px) { .amount-receiver { flex-direction: row; } }',
    '',
    '    .amount-box {',
    '      flex: 1;',
    '      position: relative;',
    '      border: 2px solid var(--brand-primary);',
    '      border-radius: 12px;',
    '      background: var(--surface-card);',
    '      padding: 20px;',
    '      min-height: 90px;',
    '      display: flex;',
    '      flex-direction: column;',
    '      align-items: center;',
    '      justify-content: center;',
    '    }',
    '    .amount-box::before {',
    '      content: "";',
    '      position: absolute;',
    '      inset: 2px;',
    '      border: 1px solid var(--gold-accent);',
    '      border-radius: 8px;',
    '      pointer-events: none;',
    '    }',
    '    .amount-label {',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 600;',
    '      font-size: 12px;',
    '      text-transform: uppercase;',
    '      letter-spacing: 0.1em;',
    '      color: var(--ink-muted-new);',
    '      margin-bottom: 4px;',
    '    }',
    '    .amount-value {',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 700;',
    '      font-size: 28px;',
    '      color: var(--gold-accent);',
    '    }',
    '    .amount-words {',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-weight: 400;',
    '      font-size: 12px;',
    '      color: var(--ink-primary);',
    '      margin-top: 8px;',
    '      text-align: center;',
    '      line-height: 1.4;',
    '    }',
    '',
    '    .receiver-box {',
    '      flex: 1;',
    '      display: flex;',
    '      flex-direction: column;',
    '      align-items: flex-end;',
    '      justify-content: center;',
    '      text-align: right;',
    '    }',
    '    .receiver-name {',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-size: 12px;',
    '      color: var(--ink-primary);',
    '    }',
    '    .receiver-name strong { font-weight: 600; }',
    '    .signature-line { width: 100%; border-top: 1px solid var(--ink-muted); padding-top: 8px; margin-top: 8px; }',
    '    .signature-text { font-family: "Poppins", "Noto Sans Devanagari", sans-serif; font-weight: 500; font-size: 12px; color: var(--ink-muted); }',
    '',
    '    .footer-band { margin: 20px -12px -12px -12px; padding: 14px 12px; border-radius: 0 0 22px 22px; background: var(--brand-hero); border-top: 2px solid var(--brand-primary); }',
    '    .footer-band p { color: white; text-align: center; font-family: "Poppins", "Noto Sans Devanagari", sans-serif; font-size: 12.5px; line-height: 1.6; }',
    '',
    '    @media print { .no-print { display: none !important; } body { background: white; } .print-sheet { box-shadow: none; border: none; max-width: none; } }',
    '  </style>',
    '</head>',
    '<body>',
    '  <article class="print-sheet" aria-label="Receipt ' + escapedReceiptNo + '">',
    '    <div class="watermark"><svg viewBox="0 0 100 100" fill="#E3F3EA"><path d="M50 4 L60 35 L95 35 L68 55 L78 90 L50 70 L22 90 L32 55 L5 35 L40 35 Z"/></svg></div>',
    statusWatermarkHtml,
    '    <div class="double-border-outer"></div>',
    '    <div class="double-border-inner"></div>',
    '    <div class="header-band">',
    '      <div class="corner-icon left"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12c0 3.74 2.17 6.95 5.2 8.6L12 22l4.8-1.4C19.83 18.95 22 15.74 22 12S17.52 2 12 2zm0 2c3.53 0 6.43 2.61 6.92 6H21.17C20.63 5.02 15.84 2 12 2zm7 13.78C17.2 15.3 14.26 16 12 16c-2.26 0-5.2-.7-7.17-2.22L12 4.4l7.17 11.38z"/></svg></div>',
    '      <div class="corner-icon right"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12c0 3.74 2.17 6.95 5.2 8.6L12 22l4.8-1.4C19.83 18.95 22 15.74 22 12S17.52 2 12 2zm0 2c3.53 0 6.43 2.61 6.92 6H21.17C20.63 5.02 15.84 2 12 2zm7 13.78C17.2 15.3 14.26 16 12 16c-2.26 0-5.2-.7-7.17-2.22L12 4.4l7.17 11.38z"/></svg></div>',
    '      <h1>' + escapedMasjidName + '</h1>',
    metaHtml,
    '      <div class="receipt-info">',
    '        <div class="info-item" style="text-align: left;">',
    '          <label>रसीद संख्या</label>',
    '          <div class="value">' + escapedReceiptNo + '</div>',
    '        </div>',
    '        <div class="info-item" style="text-align: right;">',
    '          <label>दिनांक</label>',
    '          <div class="value">' + escapedPaymentDate + '</div>',
    '        </div>',
    '      </div>',
    '    </div>',
    '    <div class="ribbon"><span>रसीद</span></div>',
    '    <div class="fields">',
    '      <div class="field-row">',
    '        <div class="field"><div class="field-content"><label class="field-label">मोहतरम जनाब</label><div class="field-value-line"><span class="field-value field-value-strong">' + escapedDonorName + '</span></div></div></div>',
    '      </div>',
    '      <div class="field-row"><div class="field"><div class="field-content"><label class="field-label">रुपये शब्दों में</label><div class="field-value-line"><span class="field-value field-value-text">' + escapedAmountWords + '</span></div></div></div></div>',
    '      <div class="field-row">',
    '        <div class="field"><div class="field-content"><label class="field-label">आवंटन श्रेणी</label><div class="field-value-line"><span class="field-value field-value-strong">' + escapedCategoryName + '</span></div></div></div>',
    '        <div class="field"><div class="field-content"><label class="field-label">भुगतान का तरीका</label><div class="payment-modes">' + paymentModesHtml + '</div></div></div>',
    '      </div>',
    '    </div>',
    '    <div class="amount-receiver">',
    '      <div class="amount-box">',
    '        <p class="amount-label">प्राप्त राशि</p>',
    '        <p class="amount-value">रु. ' + escapedAmountDigits + '/-</p>',
    '        <p class="amount-words">' + escapedAmountWords + '</p>',
    '      </div>',
    '      <div class="receiver-box">',
    '        <p class="receiver-name">प्राप्तकर्ता: <strong>' + escapedCollector + '</strong></p>',
    '        <div class="signature-line"><p class="signature-text">अधिकृत हस्ताक्षर</p></div>',
    '      </div>',
    '    </div>',
    '    <div class="footer-band"><p>' + escapedFooterText + '</p></div>',
    '  </article>',
    '</body>',
    '</html>'
  ];
  return htmlParts.join('\n');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, "\x22")
    .replace(/'/g, "&#039;");
}