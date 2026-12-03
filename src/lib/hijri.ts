// Hijri (Islamic) calendar helpers built on the browser/Node Intl Umm al-Qura calendar.
// No external package. A per-masjid +/- day adjustment covers local moon sighting.

export type HijriLocale = "en" | "hi" | "ur";

export type HijriSettings = { adjustment: number; events: string[] };

export const HIJRI_EVENTS = [
  { key: "islamicNewYear", month: 1, day: 1 },
  { key: "ashura", month: 1, day: 10 },
  { key: "miladUnNabi", month: 3, day: 12 },
  { key: "shabEMeraj", month: 7, day: 27 },
  { key: "shabEBarat", month: 8, day: 15 },
  { key: "ramzanStart", month: 9, day: 1 },
  { key: "shabEQadr", month: 9, day: 27 },
  { key: "eidUlFitr", month: 10, day: 1 },
  { key: "arafah", month: 12, day: 9 },
  { key: "eidUlAdha", month: 12, day: 10 },
] as const;

export type HijriEventKey = (typeof HIJRI_EVENTS)[number]["key"];
export const ALL_EVENT_KEYS = HIJRI_EVENTS.map((e) => e.key) as string[];

const EVENT_LABELS: Record<HijriLocale, Record<HijriEventKey, string>> = {
  en: { islamicNewYear: "Islamic New Year", ashura: "Ashura (Muharram)", miladUnNabi: "Milad-un-Nabi", shabEMeraj: "Shab-e-Meraj", shabEBarat: "Shab-e-Barat", ramzanStart: "Ramzan begins", shabEQadr: "Shab-e-Qadr", eidUlFitr: "Eid-ul-Fitr", arafah: "Day of Arafah", eidUlAdha: "Eid-ul-Adha" },
  hi: { islamicNewYear: "इस्लामी नया साल", ashura: "आशूरा (मुहर्रम)", miladUnNabi: "मीलाद-उन-नबी", shabEMeraj: "शब-ए-मेराज", shabEBarat: "शब-ए-बारात", ramzanStart: "रमज़ान शुरू", shabEQadr: "शब-ए-क़द्र", eidUlFitr: "ईद-उल-फ़ित्र", arafah: "यौम-ए-अरफ़ा", eidUlAdha: "ईद-उल-अज़हा" },
  ur: { islamicNewYear: "اسلامی نیا سال", ashura: "عاشورہ (محرم)", miladUnNabi: "میلاد النبی", shabEMeraj: "شبِ معراج", shabEBarat: "شبِ برات", ramzanStart: "آغازِ رمضان", shabEQadr: "شبِ قدر", eidUlFitr: "عید الفطر", arafah: "یومِ عرفہ", eidUlAdha: "عید الاضحیٰ" },
};

const MONTHS: Record<HijriLocale, string[]> = {
  en: ["Muharram", "Safar", "Rabi-ul-Awwal", "Rabi-us-Sani", "Jumada-al-Ula", "Jumada-al-Akhirah", "Rajab", "Shaban", "Ramzan", "Shawwal", "Zil-Qadah", "Zil-Hijjah"],
  hi: ["मुहर्रम", "सफ़र", "रबी-उल-अव्वल", "रबी-उस-सानी", "जमादी-उल-अव्वल", "जमादी-उस-सानी", "रजब", "शाबान", "रमज़ान", "शव्वाल", "ज़िल-क़ादा", "ज़िल-हिज्जा"],
  ur: ["محرم", "صفر", "ربیع الاول", "ربیع الثانی", "جمادی الاول", "جمادی الثانی", "رجب", "شعبان", "رمضان", "شوال", "ذوالقعدہ", "ذوالحجہ"],
};

export const HIJRI_UI: Record<HijriLocale, Record<string, string>> = {
  en: { tab: "Hijri Calendar", today: "Today (Hijri)", adjustment: "Moon sighting adjustment", adjHelp: "If the local moon was sighted a day earlier or later, shift the Hijri date here.", days: "day(s)", events: "Islamic events to show members", save: "Save", saved: "Saved", upcoming: "Upcoming Islamic events", daysLeft: "{n} days left", todayEvt: "Today", tomorrow: "Tomorrow", ah: "AH" },
  hi: { tab: "हिजरी कैलेंडर", today: "आज (हिजरी)", adjustment: "चाँद देखने के हिसाब से बदलाव", adjHelp: "अगर यहाँ चाँद एक दिन पहले या बाद में दिखा है, तो हिजरी तारीख यहाँ से आगे-पीछे करें।", days: "दिन", events: "मेम्बर्स को कौन से इस्लामी दिन दिखाएँ", save: "सेव करें", saved: "सेव हो गया", upcoming: "आने वाले इस्लामी दिन", daysLeft: "{n} दिन बाक़ी", todayEvt: "आज", tomorrow: "कल", ah: "हि." },
  ur: { tab: "ہجری کیلنڈر", today: "آج (ہجری)", adjustment: "رویتِ ہلال کے مطابق تبدیلی", adjHelp: "اگر یہاں چاند ایک دن پہلے یا بعد میں نظر آیا ہو تو ہجری تاریخ یہاں سے آگے پیچھے کریں۔", days: "دن", events: "ممبران کو کون سے اسلامی دن دکھائیں", save: "محفوظ کریں", saved: "محفوظ ہو گیا", upcoming: "آنے والے اسلامی دن", daysLeft: "{n} دن باقی", todayEvt: "آج", tomorrow: "کل", ah: "ھ" },
};

export function eventLabel(locale: HijriLocale, key: string): string {
  return EVENT_LABELS[locale][key as HijriEventKey] ?? key;
}

/** Reads the Masjid.hijriSettings JSON safely; missing → defaults (0, all events). */
export function parseHijriSettings(raw: unknown): HijriSettings {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const adj = Number(obj.adjustment);
  const events = Array.isArray(obj.events) ? obj.events.filter((e): e is string => ALL_EVENT_KEYS.includes(e as string)) : ALL_EVENT_KEYS;
  return { adjustment: Number.isFinite(adj) ? Math.max(-2, Math.min(2, Math.round(adj))) : 0, events };
}

const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Kolkata" });

const DAY = 86_400_000;

/** Hijri day/month/year for a Gregorian instant, shifted by the masjid adjustment. */
export function toHijri(date: Date, adjustment = 0): { day: number; month: number; year: number } {
  const parts = fmt.formatToParts(new Date(date.getTime() + adjustment * DAY));
  const n = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
  return { day: n("day"), month: n("month"), year: n("year") };
}

export function formatHijri(date: Date, adjustment: number, locale: HijriLocale): string {
  const h = toHijri(date, adjustment);
  return `${h.day} ${MONTHS[locale][h.month - 1]} ${h.year} ${HIJRI_UI[locale].ah}`;
}

export type UpcomingHijriEvent = { key: string; label: string; date: Date; daysLeft: number; hijri: string };

/** Next occurrences (within ~1 Hijri year) of the enabled events, soonest first. */
export function upcomingHijriEvents(now: Date, settings: HijriSettings, locale: HijriLocale, limit = 4): UpcomingHijriEvent[] {
  const out: UpcomingHijriEvent[] = [];
  const wanted = HIJRI_EVENTS.filter((e) => settings.events.includes(e.key));
  for (let i = 0; i <= 360 && out.length < wanted.length; i++) {
    const d = new Date(now.getTime() + i * DAY);
    const h = toHijri(d, settings.adjustment);
    const ev = wanted.find((e) => e.month === h.month && e.day === h.day && !out.some((o) => o.key === e.key));
    if (ev) out.push({ key: ev.key, label: eventLabel(locale, ev.key), date: d, daysLeft: i, hijri: `${h.day} ${MONTHS[locale][h.month - 1]}` });
  }
  return out.slice(0, limit);
}
