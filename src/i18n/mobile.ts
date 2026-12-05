import { cookies } from "next/headers";
import { isLocale, type Locale } from "./config";

/** Strings for mobile numbers: the one-number-one-member rule and mobile login. */
const en = {
  errMobile: "Enter a valid 10-digit mobile number (starts with 6-9).",
  errNumberTaken: "This mobile number is already saved on member #{no} ({name}) of this masjid.",
  errAltSameAsPrimary: "The alternate mobile number cannot be the same as the primary number.",
  errLoginTaken: "This mobile number is already used for another login.",
  loginLabel: "Mobile number",
  loginPlaceholder: "10-digit mobile number",
  loginHelp: "You can also use your email if you have one.",
  errLoginId: "Enter your 10-digit mobile number.",
  errTooMany: "Too many wrong attempts from this device. Please try again after 15 minutes.",
  errMobileRequired: "Mobile number is required. It is used to sign in.",
  switchTitle: "Switch to",
  roleSuperAdmin: "Platform admin",
  roleAdmin: "Masjid admin",
  roleCollector: "Collector",
  roleAuditor: "Auditor",
  roleMember: "Member",
};

const hi: typeof en = {
  errMobile: "सही 10 अंकों का मोबाइल नंबर डालें (6-9 से शुरू)।",
  errNumberTaken: "यह मोबाइल नंबर इस मस्जिद के मेंबर #{no} ({name}) पर पहले से सेव है।",
  errAltSameAsPrimary: "दूसरा मोबाइल नंबर पहले नंबर जैसा नहीं हो सकता।",
  errLoginTaken: "यह मोबाइल नंबर किसी दूसरे लॉग-इन में पहले से इस्तेमाल हो रहा है।",
  loginLabel: "मोबाइल नंबर",
  loginPlaceholder: "10 अंकों का मोबाइल नंबर",
  loginHelp: "चाहें तो अपना ईमेल भी डाल सकते हैं।",
  errLoginId: "अपना 10 अंकों का मोबाइल नंबर डालें।",
  errTooMany: "इस डिवाइस से बहुत बार गलत कोशिश हुई। 15 मिनट बाद फिर कोशिश करें।",
  errMobileRequired: "मोबाइल नंबर ज़रूरी है। इसी से लॉग-इन होता है।",
  switchTitle: "यहाँ जाएँ",
  roleSuperAdmin: "प्लेटफ़ॉर्म एडमिन",
  roleAdmin: "मस्जिद एडमिन",
  roleCollector: "कलेक्टर",
  roleAuditor: "ऑडिटर",
  roleMember: "मेंबर",
};

const ur: typeof en = {
  errMobile: "درست 10 ہندسوں کا موبائل نمبر لکھیں (6 سے 9 سے شروع)۔",
  errNumberTaken: "یہ موبائل نمبر اس مسجد کے ممبر #{no} ({name}) پر پہلے سے محفوظ ہے۔",
  errAltSameAsPrimary: "دوسرا موبائل نمبر پہلے نمبر جیسا نہیں ہو سکتا۔",
  errLoginTaken: "یہ موبائل نمبر کسی دوسرے لاگ اِن میں پہلے سے استعمال ہو رہا ہے۔",
  loginLabel: "موبائل نمبر",
  loginPlaceholder: "10 ہندسوں کا موبائل نمبر",
  loginHelp: "چاہیں تو اپنا ای میل بھی لکھ سکتے ہیں۔",
  errLoginId: "اپنا 10 ہندسوں کا موبائل نمبر لکھیں۔",
  errTooMany: "اس ڈیوائس سے بہت بار غلط کوشش ہوئی۔ 15 منٹ بعد دوبارہ کوشش کریں۔",
  errMobileRequired: "موبائل نمبر ضروری ہے۔ اسی سے لاگ اِن ہوتا ہے۔",
  switchTitle: "یہاں جائیں",
  roleSuperAdmin: "پلیٹ فارم ایڈمن",
  roleAdmin: "مسجد ایڈمن",
  roleCollector: "کلیکٹر",
  roleAuditor: "آڈیٹر",
  roleMember: "ممبر",
};

export type MobileKey = keyof typeof en;
export type MobileText = Record<MobileKey, string>;
export const MOBILE_TEXT: Record<Locale, MobileText> = { en, hi, ur };

export function mobileText(locale: Locale): MobileText {
  return MOBILE_TEXT[locale] ?? hi;
}

/** Strings for the language in the visitor's cookie (Hindi by default). */
export async function getMobileText(): Promise<MobileText> {
  const store = await cookies();
  const value = store.get("masjid_locale")?.value;
  return mobileText(isLocale(value) ? value : "hi");
}

/** Role names for the switch menu, in the given language. */
export function roleLabels(m: MobileText): Record<string, string> {
  return { SUPER_ADMIN: m.roleSuperAdmin, ADMIN: m.roleAdmin, COLLECTOR: m.roleCollector, AUDITOR: m.roleAuditor, MEMBER: m.roleMember };
}
