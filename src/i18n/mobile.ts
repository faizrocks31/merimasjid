import { cookies } from "next/headers";
import { isLocale, type Locale } from "./config";

/** Strings for mobile numbers: the one-number-one-member rule and mobile login. */
const en = {
  errMobile: "Enter a valid 10-digit mobile number (starts with 6-9).",
  errNumberTaken: "This mobile number is already saved on member #{no} ({name}) of this masjid.",
  errAltSameAsPrimary: "The alternate mobile number cannot be the same as the primary number.",
  errLoginTaken: "This mobile number is already used for another login.",
};

const hi: typeof en = {
  errMobile: "सही 10 अंकों का मोबाइल नंबर डालें (6-9 से शुरू)।",
  errNumberTaken: "यह मोबाइल नंबर इस मस्जिद के मेंबर #{no} ({name}) पर पहले से सेव है।",
  errAltSameAsPrimary: "दूसरा मोबाइल नंबर पहले नंबर जैसा नहीं हो सकता।",
  errLoginTaken: "यह मोबाइल नंबर किसी दूसरे लॉग-इन में पहले से इस्तेमाल हो रहा है।",
};

const ur: typeof en = {
  errMobile: "درست 10 ہندسوں کا موبائل نمبر لکھیں (6 سے 9 سے شروع)۔",
  errNumberTaken: "یہ موبائل نمبر اس مسجد کے ممبر #{no} ({name}) پر پہلے سے محفوظ ہے۔",
  errAltSameAsPrimary: "دوسرا موبائل نمبر پہلے نمبر جیسا نہیں ہو سکتا۔",
  errLoginTaken: "یہ موبائل نمبر کسی دوسرے لاگ اِن میں پہلے سے استعمال ہو رہا ہے۔",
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
