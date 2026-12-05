import type { Locale } from "@/i18n/config";
import type { MemberFormError } from "@/modules/members/new-member-validation";

const en = {
  step1: "Basic details",
  step2: "More details",
  stepOf: "Step {n} of 2",
  step1Hint: "Only these are needed to add a member.",
  step2Hint: "Optional. You can skip this and save now.",
  next: "Next",
  save: "Save member",
  saving: "Saving…",
  back: "Back",
  cancel: "Cancel",
  fixErrors: "Please fix the fields marked in red.",
  mobileHint: "10-digit number. It is also the member's login.",
  altHint: "A different number from the main mobile.",
  emailHint: "Optional.",
  errors: {
    required: "This is required.",
    tooLong: "This is too long.",
    nameChars: "Use letters, spaces, dots, hyphens only.",
    mobile: "Enter a valid 10-digit mobile number (starts with 6-9).",
    altSame: "The alternate mobile cannot be the same as the main mobile.",
    email: "Enter a valid email, like name@example.com.",
    dateInvalid: "This date does not exist.",
    dateFuture: "The date cannot be in the future.",
    status: "Choose Active or Inactive.",
  } satisfies Record<MemberFormError, string>,
};

export type MemberWizardStrings = typeof en;

const hi: MemberWizardStrings = {
  step1: "बुनियादी जानकारी",
  step2: "और जानकारी",
  stepOf: "स्टेप {n} / 2",
  step1Hint: "सदस्य जोड़ने के लिए बस यही ज़रूरी है।",
  step2Hint: "ज़रूरी नहीं। चाहें तो अभी सेव कर दें।",
  next: "आगे",
  save: "सदस्य सेव करें",
  saving: "सेव हो रहा है…",
  back: "पीछे",
  cancel: "रद्द करें",
  fixErrors: "लाल निशान वाली जगहें ठीक करें।",
  mobileHint: "10 अंकों का नंबर। यही सदस्य का लॉग-इन भी है।",
  altHint: "मुख्य मोबाइल से अलग नंबर।",
  emailHint: "ज़रूरी नहीं।",
  errors: {
    required: "यह ज़रूरी है।",
    tooLong: "यह बहुत लंबा है।",
    nameChars: "सिर्फ़ अक्षर, स्पेस, बिंदु और हाइफ़न इस्तेमाल करें।",
    mobile: "सही 10 अंकों का मोबाइल नंबर डालें (6-9 से शुरू)।",
    altSame: "वैकल्पिक मोबाइल मुख्य मोबाइल जैसा नहीं हो सकता।",
    email: "सही ईमेल डालें, जैसे name@example.com।",
    dateInvalid: "यह तारीख मौजूद नहीं है।",
    dateFuture: "तारीख आगे की नहीं हो सकती।",
    status: "सक्रिय या निष्क्रिय चुनें।",
  },
};

const ur: MemberWizardStrings = {
  step1: "بنیادی معلومات",
  step2: "مزید معلومات",
  stepOf: "مرحلہ {n} / 2",
  step1Hint: "ممبر شامل کرنے کے لیے بس یہی ضروری ہے۔",
  step2Hint: "لازمی نہیں۔ چاہیں تو ابھی محفوظ کر دیں۔",
  next: "آگے",
  save: "ممبر محفوظ کریں",
  saving: "محفوظ ہو رہا ہے…",
  back: "پیچھے",
  cancel: "منسوخ کریں",
  fixErrors: "سرخ نشان والی جگہیں درست کریں۔",
  mobileHint: "10 ہندسوں کا نمبر۔ یہی ممبر کا لاگ اِن بھی ہے۔",
  altHint: "مرکزی موبائل سے مختلف نمبر۔",
  emailHint: "لازمی نہیں۔",
  errors: {
    required: "یہ ضروری ہے۔",
    tooLong: "یہ بہت لمبا ہے۔",
    nameChars: "صرف حروف، خالی جگہ، نقطہ اور ہائفن استعمال کریں۔",
    mobile: "درست 10 ہندسوں کا موبائل نمبر لکھیں (6 سے 9 سے شروع)۔",
    altSame: "متبادل موبائل مرکزی موبائل جیسا نہیں ہو سکتا۔",
    email: "درست ای میل لکھیں، جیسے name@example.com۔",
    dateInvalid: "یہ تاریخ موجود نہیں ہے۔",
    dateFuture: "تاریخ آئندہ کی نہیں ہو سکتی۔",
    status: "فعال یا غیر فعال منتخب کریں۔",
  },
};

export function memberWizardStrings(locale: Locale): MemberWizardStrings {
  return locale === "en" ? en : locale === "ur" ? ur : hi;
}
