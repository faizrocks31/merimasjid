import type { buildReceiptView } from "@/modules/receipts/view";

/**
 * The Hindi receipt message. Used by the receipt page's WhatsApp button and by
 * the member's in-app/Telegram "payment received" notification, so both match.
 * `withPdfLine` adds the "PDF attached" line (only true when a PDF is shared).
 */
export function buildWhatsappText(view: ReturnType<typeof buildReceiptView>, withPdfLine = true): string {
  const signature = [view.masjid.name, view.masjid.phone].filter(Boolean).join(", ");
  return [
    `अस्सलामु अलैकुम ${view.donorName},`,
    "",
    `${view.masjid.name} की तरफ़ से आपका शुक्रिया।`,
    `रसीद नंबर: ${view.receiptNo}`,
    `रक़म: ${view.amountText}`,
    `तारीख़: ${view.paymentDate}`,
    view.categoryText !== "—" ? `मद: ${view.categoryText}` : null,
    "",
    withPdfLine ? "रसीद की PDF साथ में भेजी गई है।" : null,
    "जज़ाकल्लाह ख़ैर 🤲",
    signature,
  ]
    .filter((line) => line !== null)
    .join("\n");
}

/** Short Hindi text for the automatic "payment received" notification. */
export function buildPaymentNotificationText(view: ReturnType<typeof buildReceiptView>): string {
  return [
    `अस्सलामु अलैकुम ${view.donorName},`,
    "",
    `रसीद नंबर: ${view.receiptNo}`,
    `रक़म: ${view.amountText}`,
    `तारीख़: ${view.paymentDate}`,
    view.categoryText !== "—" ? `मद: ${view.categoryText}` : null,
    "",
    "जज़ाकल्लाह ख़ैर",
    view.masjid.name,
  ]
    .filter((line) => line !== null)
    .join("\n");
}
