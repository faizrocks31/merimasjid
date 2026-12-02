import { formatPaise } from "@/lib/money";
import type { MemberPending } from "./pending";

/**
 * WhatsApp link that opens a chat with the member, pre-filled with a Hindi
 * reminder of what they owe. Returns null when the member has no phone.
 * (One chat at a time works without the WhatsApp Business API.)
 */
export function whatsappReminderLink(p: MemberPending, masjidName: string): string | null {
  const digits = (p.phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const phone = digits.length === 10 ? `91${digits}` : digits;

  const lines = p.groups.map((g) => `• ${g.name}${g.detail ? ` (${g.detail})` : ""}: ${formatPaise(g.amountPaise)}`);
  const text = [
    `अस्सलामु अलैकुम ${p.fullName},`,
    "",
    `${masjidName} में आपका ${formatPaise(p.totalPaise)} बकाया है:`,
    ...lines,
    "",
    "मेहरबानी करके जल्द अदा कर दें।",
    "जज़ाकल्लाह ख़ैर 🤲",
    masjidName,
  ].join("\n");

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
