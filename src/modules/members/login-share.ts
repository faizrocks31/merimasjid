import { formatMobile } from "@/lib/phone";
import { whatsappPhone } from "@/modules/dues/reminder";

export type LoginShare = { text: string; whatsappUrl: string | null; mobile: string; password: string };

/**
 * The message an admin sends a member with their login: the portal link, the
 * mobile number (username) and the system-made password, one per line so the
 * member can copy each. Hindi, like the other WhatsApp messages.
 */
export function buildLoginShare(p: { name: string; masjidName: string; mobile: string; password: string; appUrl: string }): LoginShare {
  const text = [
    `अस्सलामु अलैकुम ${p.name},`,
    "",
    `${p.masjidName} के मेंबर पोर्टल का लॉग-इन:`,
    "",
    `लिंक: ${p.appUrl.replace(/\/$/, "")}/portal/login`,
    `यूज़रनेम (मोबाइल): ${p.mobile}`,
    `पासवर्ड: ${p.password}`,
    "",
    "पहली बार लॉग-इन करने पर अपना नया पासवर्ड बनाना होगा।",
    "जज़ाकल्लाह ख़ैर",
    p.masjidName,
  ].join("\n");
  const phone = whatsappPhone(p.mobile);
  return {
    text,
    whatsappUrl: phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : null,
    mobile: formatMobile(p.mobile),
    password: p.password,
  };
}
