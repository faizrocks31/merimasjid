import type { Browser } from "playwright-core";
import type { ReceiptView } from "@/modules/receipts/view";
import { PAYMENT_MODE_LABELS } from "@/lib/constants";
import { RECEIPT_FOOTER_TEXT, FLOURISH_SVG_PATH } from "@/components/receipts/receipt-branding";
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
let logoDataUrlCache: string | null = null;

/** The header logo as a data: URL (the PDF page has no server to fetch from). */
async function getLogoDataUrl(): Promise<string> {
  if (logoDataUrlCache !== null) return logoDataUrlCache;
  try {
    const bytes = await readFile(path.join(process.cwd(), "public", "receipt-logo.png"));
    logoDataUrlCache = `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    console.warn("[receipt-pdf] Logo file not found: public/receipt-logo.png");
    logoDataUrlCache = "";
  }
  return logoDataUrlCache;
}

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
    const [fontFaceCss, logoDataUrl] = await Promise.all([getFontFaces(), getLogoDataUrl()]);

    // Build HTML content
    const html = buildReceiptHtml(view, taxNote, fontFaceCss, logoDataUrl);

    // Set content and wait for fonts to load
    // Everything is inline (fonts are data: URLs), so "load" is enough; then
    // wait for the web fonts so text is never printed in a fallback face.
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    // Generate the PDF
    const pdfBuffer = await page.pdf({
      // A5 landscape (210mm x 148mm), matching the CSS @page size.
      format: "A5",
      landscape: true,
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
function buildReceiptHtml(view: ReceiptView, taxNote: string, fontFaceCss: string, logoDataUrl: string): string {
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
  const footerText = RECEIPT_FOOTER_TEXT;

  // Amount in digits (without ₹ symbol)
  const amountDigits = view.amountText?.replace("₹", "").replace(/,/g, "").trim() || "—";

  const escapedMasjidName = escapeHtml(masjidName);
  const escapedMasjidAddress = escapeHtml(masjidAddress);
  const escapedMasjidPhone = escapeHtml(masjidPhone);
  const escapedReceiptNo = escapeHtml(view.receiptNo);
  const escapedPaymentDate = escapeHtml(view.paymentDate);
  // Registered members: "Name (MAS-003)"; walk-in donors: name only.
  const donorLabel = view.memberNo
    ? `${view.donorName || "—"} (${view.memberNo})`
    : view.donorName || "—";
  const escapedDonorName = escapeHtml(donorLabel);
  const escapedAmountWords = escapeHtml(amountWords);
  const escapedCategoryName = escapeHtml(categoryName);
  const escapedAmountDigits = escapeHtml(amountDigits);
  const escapedCollector = escapeHtml(collector);
  const escapedFooterText = escapeHtml(footerText);
  const flourish = (cls: string) =>
    '<svg class="' + cls + '" viewBox="0 0 42 16" fill="none" stroke="#c9a227" stroke-width="1.4" stroke-linecap="round"><path d="' + FLOURISH_SVG_PATH + '"/></svg>';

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
    '    @page { size: 210mm 148mm; margin: 0; }',
    '',
    '    html, body {',
    '      width: 210mm;',
    '      height: 148mm;',
    '      font-family: "Poppins", "Noto Sans Devanagari", sans-serif;',
    '      font-size: 12px;',
    '      line-height: 1.4;',
    '      color: var(--ink-primary);',
    '      background: var(--receipt-cream);',
    '      -webkit-font-smoothing: antialiased;',
    '    }',
    '',
    '    .print-sheet {',
    '      width: 210mm;',
    '      height: 148mm;',
    '      background: var(--receipt-cream);',
    '      padding: 6mm;',
    '      position: relative;',
    '      overflow: hidden;',
    '    }',
    '    .frame {',
    '      position: relative;',
    '      height: 100%;',
    '      border: 1.5px solid var(--brand-primary);',
    '      border-radius: 18px;',
    '      overflow: hidden;',
    '      display: flex;',
    '      flex-direction: column;',
    '    }',
    '    .frame::after {',
    '      content: "";',
    '      position: absolute;',
    '      inset: 3px;',
    '      border: 1px solid var(--gold-accent);',
    '      border-radius: 15px;',
    '      pointer-events: none;',
    '    }',
    '',
    '    .watermark, .status-watermark {',
    '      position: absolute;',
    '      inset: 0;',
    '      display: flex;',
    '      align-items: center;',
    '      justify-content: center;',
    '      pointer-events: none;',
    '    }',
    '    .watermark svg { width: 45%; height: 45%; opacity: 0.5; }',
    '    .status-watermark span {',
    '      transform: rotate(-12deg);',
    '      font-size: 64px;',
    '      font-weight: 700;',
    '      color: rgba(0, 0, 0, 0.05);',
    '      white-space: nowrap;',
    '    }',
    '',
    '    .header-band {',
    '      position: relative;',
    '      padding: 16px 96px;',
    '      min-height: 96px;',
    '      display: flex;',
    '      flex-direction: column;',
    '      justify-content: center;',
    '      background: var(--brand-hero);',
    '      border-bottom: 2px solid var(--brand-primary);',
    '      text-align: center;',
    '    }',
    '    .header-band .logo { position: absolute; top: 50%; transform: translateY(-50%); height: 68px; width: auto; }',
    '    .header-band .logo.left { left: 18px; }',
    '    .header-band .logo.right { right: 18px; }',
    '    .header-band h1 { color: white; font-weight: 700; font-size: 30px; line-height: 1.2; }',
    '    .header-band .meta {',
    '      margin-top: 4px;',
    '      font-weight: 500;',
    '      font-size: 10.5px;',
    '      text-transform: uppercase;',
    '      letter-spacing: 0.08em;',
    '      color: var(--gold-accent);',
    '    }',
    '',
    '    .body { position: relative; flex: 1; display: flex; flex-direction: column; padding: 8px 18px 0; }',
    '',
    '    /* Receipt no. | title | date, on one line below the header. */',
    '    .receipt-info {',
    '      display: flex;',
    '      align-items: center;',
    '      justify-content: space-between;',
    '      gap: 12px;',
    '      white-space: nowrap;',
    '    }',
    '    .receipt-info .info-item { font-size: 12px; }',
    '    .receipt-info .info-item .k { font-weight: 700; color: var(--brand-primary); }',
    '    .receipt-info .info-item .v { font-weight: 600; color: var(--ink-primary); }',
    '    .ribbon {',
    '      padding: 3px 26px;',
    '      border-radius: 9999px;',
    '      background: var(--gold-accent);',
    '      color: black;',
    '      font-weight: 700;',
    '      font-size: 16px;',
    '    }',
    '',
    '    /* Each heading with its value beside it. */',
    '    .fields { display: flex; flex-direction: column; gap: 18px; margin-top: 18px; }',
    '    .field { display: flex; align-items: baseline; gap: 10px; }',
    '    .field-label { flex: none; font-weight: 700; font-size: 15px; color: var(--brand-primary); white-space: nowrap; }',
    '    .field-value-line { flex: 1; min-width: 0; border-bottom: 1.5px dotted var(--brand-primary); padding: 0 4px 1px; }',
    '    .field-value { font-weight: 500; font-size: 14.5px; color: var(--ink-primary); }',
    '    .field-value-strong { font-weight: 600; }',
    '    .field-value-text { font-weight: 400; }',
    '',
    '    .payment-modes { display: flex; flex-wrap: wrap; gap: 16px; }',
    '    .payment-mode-item { display: flex; align-items: center; gap: 6px; }',
    '    .payment-mode-item input { width: 14px; height: 14px; accent-color: var(--brand-primary); }',
    '    .payment-mode-item span { font-size: 13.5px; color: var(--ink-primary); }',
    '',
    '    .amount-receiver { display: flex; align-items: center; gap: 24px; margin-top: auto; padding: 10px 0; }',
    '    .amount-box {',
    '      flex: 1;',
    '      position: relative;',
    '      border: 2px solid var(--brand-primary);',
    '      border-radius: 12px;',
    '      background: var(--surface-card);',
    '      padding: 8px 14px;',
    '      display: flex;',
    '      align-items: center;',
    '      justify-content: center;',
    '      gap: 14px;',
    '    }',
    '    .amount-box::before { content: ""; position: absolute; inset: 2px; border: 1px solid var(--gold-accent); border-radius: 8px; pointer-events: none; }',
    '    .amount-label { font-weight: 600; font-size: 12px; color: var(--ink-muted-new); }',
    '    .amount-value { font-weight: 700; font-size: 24px; color: var(--gold-accent); white-space: nowrap; }',
    '',
    '    .receiver-box { flex: 1; display: flex; flex-direction: column; align-items: flex-end; text-align: right; }',
    '    .receiver-name { font-size: 12px; color: var(--ink-primary); }',
    '    .receiver-name strong { font-weight: 600; }',
    '    .signature-line { width: 100%; border-top: 1px solid var(--ink-muted); padding-top: 4px; margin-top: 22px; }',
    '    .signature-text { font-weight: 500; font-size: 11.5px; color: var(--ink-muted); }',
    '',
    '    .footer-band { padding: 7px 12px; background: var(--brand-hero); border-top: 2px solid var(--brand-primary); }',
    '    .footer-band { display: flex; align-items: center; justify-content: center; gap: 14px; }',
    '    .footer-band p { color: var(--gold-accent); text-align: center; font-weight: 600; font-size: 14px; line-height: 1.5; }',
    '    .footer-band svg { width: 40px; height: 16px; flex: none; }',
    '    .footer-band svg.flip { transform: scaleX(-1); }',
    '  </style>',
    '</head>',
    '<body>',
    '  <article class="print-sheet" aria-label="Receipt ' + escapedReceiptNo + '">',
    '   <div class="frame">',
    '    <div class="watermark"><svg viewBox="0 0 100 100" fill="#E3F3EA"><path d="M50 4 L60 35 L95 35 L68 55 L78 90 L50 70 L22 90 L32 55 L5 35 L40 35 Z"/></svg></div>',
    statusWatermarkHtml,
    '    <div class="header-band">',
    (logoDataUrl ? '      <img class="logo left" src="' + logoDataUrl + '" alt="" />' : ''),
    (logoDataUrl ? '      <img class="logo right" src="' + logoDataUrl + '" alt="" />' : ''),
    '      <h1>' + escapedMasjidName + '</h1>',
    metaHtml,
    '    </div>',
    '    <div class="body">',
    '      <div class="receipt-info">',
    '        <div class="info-item"><span class="k">रसीद संख्या:</span> <span class="v">' + escapedReceiptNo + '</span></div>',
    '        <div class="ribbon">रसीद</div>',
    '        <div class="info-item"><span class="k">दिनांक:</span> <span class="v">' + escapedPaymentDate + '</span></div>',
    '      </div>',
    '      <div class="fields">',
    '        <div class="field"><span class="field-label">मोहतरम जनाब:</span><div class="field-value-line"><span class="field-value field-value-strong">' + escapedDonorName + '</span></div></div>',
    '        <div class="field"><span class="field-label">रुपये शब्दों में:</span><div class="field-value-line"><span class="field-value field-value-text">' + escapedAmountWords + '</span></div></div>',
    '        <div class="field"><span class="field-label">आवंटन श्रेणी:</span><div class="field-value-line"><span class="field-value field-value-strong">' + escapedCategoryName + '</span></div></div>',
    '        <div class="field"><span class="field-label">भुगतान का तरीका:</span><div class="payment-modes">' + paymentModesHtml + '</div></div>',
    '      </div>',
    '      <div class="amount-receiver">',
    '        <div class="amount-box">',
    '          <p class="amount-label">प्राप्त राशि</p>',
    '          <p class="amount-value">रु. ' + escapedAmountDigits + '/-</p>',
    '        </div>',
    '        <div class="receiver-box">',
    '          <p class="receiver-name">प्राप्तकर्ता: <strong>' + escapedCollector + '</strong></p>',
    '          <div class="signature-line"><p class="signature-text">अधिकृत हस्ताक्षर</p></div>',
    '        </div>',
    '      </div>',
    '    </div>',
    '    <div class="footer-band">' + flourish('') + '<p>' + escapedFooterText + '</p>' + flourish('flip') + '</div>',
    '   </div>',
    '  </article>',
    '</body>',
    '</html>'
  ];
  return htmlParts.join('\n');
}

function escapeHtml(str: string): string {
  // Real entity escaping: names and notes are user-entered and this HTML is
  // rendered by a browser on the server.
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
