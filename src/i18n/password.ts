import { cookies } from "next/headers";
import { isLocale, type Locale } from "./config";

/**
 * Strings for the first-password flow: the change-password screen, the login
 * messages about a locked account, and the reset buttons.
 */
const en = {
  changeTitle: "Create your new password",
  changeIntro: "Your first password was given to you by the masjid. Please choose a password only you know.",
  changeVoluntary: "Change password",
  daysLeft: "Please change your password. {n} days left before this account is locked.",
  currentPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm new password",
  hintMin: "At least 8 characters. Do not use your mobile number.",
  save: "Save password",
  saving: "Saving…",
  signOut: "Sign out",
  errCurrentWrong: "The current password is not correct.",
  errShort: "The new password must be at least 8 characters.",
  errSame: "The new password must be different from the current one.",
  errPhone: "Do not use your mobile number as your password.",
  errMismatch: "The two new passwords do not match.",
  errGeneric: "Something went wrong. Please try again.",
  errLocked: "Too many wrong attempts. Please wait 15 minutes and try again.",
  loginInvalid: "Mobile number or password is wrong.",
  loginExpired: "You did not change your first password within 30 days, so this account is locked. Please ask your masjid admin to reset your password.",
  loginExpiredAdmin: "You did not change your first password within 30 days, so this account is locked. Please ask the platform admin to reset your password.",
  // Reset buttons
  resetPassword: "Reset password",
  resetTitle: "Reset password for {name}?",
  resetBody: "Their password will become their mobile number again. They must create a new password the next time they sign in, within 30 days.",
  resetConfirm: "Yes, reset",
  resetCancel: "Cancel",
  resetDone: "Password reset. {name} can sign in with their mobile number and must then create a new password.",
  // Member "send password" (a new password made by the system, sent on WhatsApp)
  sendPassword: "Send password",
  sendTitle: "Send a new password to {name}?",
  sendBody: "The system will make a new password just for this member and the old one will stop working. You then send it on WhatsApp. The member must create their own password at the first sign-in.",
  sendConfirm: "Make password",
  sendDone: "New login details for {name}",
  sendHint: "Shown only now. Send it on WhatsApp or copy it. To send again later, make a new password.",
  sendWhatsapp: "Send on WhatsApp",
  sendCopy: "Copy message",
  sendCopied: "Copied",
  sendClose: "Done",
  sendUsername: "Username (mobile)",
  sendPasswordLabel: "Password",
  errNoPhone: "This person has no mobile number saved, so the password cannot be reset. Add the mobile number first.",
  errNoLogin: "This person has no login account.",
  errIsStaff: "This person is staff. Staff passwords are reset by the masjid admin or the platform admin from the staff screen.",
  errNotAllowed: "You are not allowed to do this.",
  statusNotChanged: "Password not changed",
  statusLocked: "Locked",
  statusChanged: "Password set",
  statusNoLogin: "No login",
  passwordColumn: "Password",
};

const hi: typeof en = {
  changeTitle: "अपना नया पासवर्ड बनाएँ",
  changeIntro: "आपका पहला पासवर्ड मस्जिद ने दिया था। कृपया ऐसा पासवर्ड चुनें जो सिर्फ़ आपको पता हो।",
  changeVoluntary: "पासवर्ड बदलें",
  daysLeft: "कृपया अपना पासवर्ड बदलें। खाता बंद होने में {n} दिन बाकी हैं।",
  currentPassword: "अभी का पासवर्ड",
  newPassword: "नया पासवर्ड",
  confirmPassword: "नया पासवर्ड दोबारा लिखें",
  hintMin: "कम से कम 8 अक्षर। मोबाइल नंबर पासवर्ड में न रखें।",
  save: "पासवर्ड सेव करें",
  saving: "सेव हो रहा है…",
  signOut: "साइन आउट",
  errCurrentWrong: "अभी का पासवर्ड सही नहीं है।",
  errShort: "नया पासवर्ड कम से कम 8 अक्षर का होना चाहिए।",
  errSame: "नया पासवर्ड अभी के पासवर्ड से अलग होना चाहिए।",
  errPhone: "मोबाइल नंबर को पासवर्ड न बनाएँ।",
  errMismatch: "दोनों नए पासवर्ड एक जैसे नहीं हैं।",
  errGeneric: "कुछ गड़बड़ हो गई। कृपया दोबारा कोशिश करें।",
  errLocked: "बहुत ज़्यादा गलत कोशिशें। कृपया 15 मिनट रुककर दोबारा कोशिश करें।",
  loginInvalid: "मोबाइल नंबर या पासवर्ड गलत है।",
  loginExpired: "आपने 30 दिन में पहला पासवर्ड नहीं बदला, इसलिए यह खाता बंद है। कृपया अपने मस्जिद एडमिन से पासवर्ड रीसेट करवाएँ।",
  loginExpiredAdmin: "आपने 30 दिन में पहला पासवर्ड नहीं बदला, इसलिए यह खाता बंद है। कृपया प्लेटफ़ॉर्म एडमिन से पासवर्ड रीसेट करवाएँ।",
  resetPassword: "पासवर्ड रीसेट करें",
  resetTitle: "{name} का पासवर्ड रीसेट करें?",
  resetBody: "उनका पासवर्ड फिर से उनका मोबाइल नंबर हो जाएगा। अगली बार साइन इन करने पर उन्हें 30 दिन के अंदर नया पासवर्ड बनाना होगा।",
  resetConfirm: "हाँ, रीसेट करें",
  resetCancel: "रद्द करें",
  resetDone: "पासवर्ड रीसेट हो गया। {name} मोबाइल नंबर से साइन इन करके नया पासवर्ड बनाएँगे।",
  sendPassword: "पासवर्ड भेजें",
  sendTitle: "{name} को नया पासवर्ड भेजें?",
  sendBody: "सिस्टम इस मेंबर के लिए अलग नया पासवर्ड बनाएगा और पुराना पासवर्ड बंद हो जाएगा। फिर आप इसे WhatsApp पर भेज सकते हैं। पहली बार लॉग-इन पर मेंबर को अपना पासवर्ड बनाना होगा।",
  sendConfirm: "पासवर्ड बनाएँ",
  sendDone: "{name} के लॉग-इन की जानकारी",
  sendHint: "यह सिर्फ़ अभी दिखेगा। WhatsApp पर भेजें या कॉपी करें। बाद में दोबारा भेजने के लिए नया पासवर्ड बनाएँ।",
  sendWhatsapp: "WhatsApp पर भेजें",
  sendCopy: "मैसेज कॉपी करें",
  sendCopied: "कॉपी हो गया",
  sendClose: "हो गया",
  sendUsername: "यूज़रनेम (मोबाइल)",
  sendPasswordLabel: "पासवर्ड",
  errNoPhone: "इनका मोबाइल नंबर सेव नहीं है, इसलिए पासवर्ड रीसेट नहीं हो सकता। पहले मोबाइल नंबर जोड़ें।",
  errNoLogin: "इनका लॉगिन खाता नहीं है।",
  errIsStaff: "यह स्टाफ़ हैं। स्टाफ़ का पासवर्ड मस्जिद एडमिन या प्लेटफ़ॉर्म एडमिन रीसेट करते हैं।",
  errNotAllowed: "आपको यह करने की अनुमति नहीं है।",
  statusNotChanged: "पासवर्ड नहीं बदला",
  statusLocked: "बंद",
  statusChanged: "पासवर्ड बना है",
  statusNoLogin: "लॉगिन नहीं",
  passwordColumn: "पासवर्ड",
};

const ur: typeof en = {
  changeTitle: "اپنا نیا پاس ورڈ بنائیں",
  changeIntro: "آپ کا پہلا پاس ورڈ مسجد نے دیا تھا۔ براہ کرم ایسا پاس ورڈ چنیں جو صرف آپ کو معلوم ہو۔",
  changeVoluntary: "پاس ورڈ تبدیل کریں",
  daysLeft: "براہ کرم اپنا پاس ورڈ تبدیل کریں۔ اکاؤنٹ بند ہونے میں {n} دن باقی ہیں۔",
  currentPassword: "موجودہ پاس ورڈ",
  newPassword: "نیا پاس ورڈ",
  confirmPassword: "نیا پاس ورڈ دوبارہ لکھیں",
  hintMin: "کم از کم 8 حروف۔ موبائل نمبر پاس ورڈ نہ رکھیں۔",
  save: "پاس ورڈ محفوظ کریں",
  saving: "محفوظ ہو رہا ہے…",
  signOut: "سائن آؤٹ",
  errCurrentWrong: "موجودہ پاس ورڈ درست نہیں ہے۔",
  errShort: "نیا پاس ورڈ کم از کم 8 حروف کا ہونا چاہیے۔",
  errSame: "نیا پاس ورڈ موجودہ پاس ورڈ سے مختلف ہونا چاہیے۔",
  errPhone: "موبائل نمبر کو پاس ورڈ نہ بنائیں۔",
  errMismatch: "دونوں نئے پاس ورڈ ایک جیسے نہیں ہیں۔",
  errGeneric: "کچھ گڑبڑ ہو گئی۔ براہ کرم دوبارہ کوشش کریں۔",
  errLocked: "بہت زیادہ غلط کوششیں۔ براہ کرم 15 منٹ رک کر دوبارہ کوشش کریں۔",
  loginInvalid: "موبائل نمبر یا پاس ورڈ غلط ہے۔",
  loginExpired: "آپ نے 30 دن میں پہلا پاس ورڈ تبدیل نہیں کیا، اس لیے یہ اکاؤنٹ بند ہے۔ براہ کرم اپنے مسجد ایڈمن سے پاس ورڈ ری سیٹ کروائیں۔",
  loginExpiredAdmin: "آپ نے 30 دن میں پہلا پاس ورڈ تبدیل نہیں کیا، اس لیے یہ اکاؤنٹ بند ہے۔ براہ کرم پلیٹ فارم ایڈمن سے پاس ورڈ ری سیٹ کروائیں۔",
  resetPassword: "پاس ورڈ ری سیٹ کریں",
  resetTitle: "{name} کا پاس ورڈ ری سیٹ کریں؟",
  resetBody: "ان کا پاس ورڈ دوبارہ ان کا موبائل نمبر ہو جائے گا۔ اگلی بار سائن اِن پر انہیں 30 دن کے اندر نیا پاس ورڈ بنانا ہوگا۔",
  resetConfirm: "ہاں، ری سیٹ کریں",
  resetCancel: "منسوخ کریں",
  resetDone: "پاس ورڈ ری سیٹ ہو گیا۔ {name} موبائل نمبر سے سائن اِن کر کے نیا پاس ورڈ بنائیں گے۔",
  sendPassword: "پاس ورڈ بھیجیں",
  sendTitle: "{name} کو نیا پاس ورڈ بھیجیں؟",
  sendBody: "سسٹم اس ممبر کے لیے الگ نیا پاس ورڈ بنائے گا اور پرانا پاس ورڈ بند ہو جائے گا۔ پھر آپ اسے WhatsApp پر بھیج سکتے ہیں۔ پہلی بار لاگ اِن پر ممبر کو اپنا پاس ورڈ بنانا ہوگا۔",
  sendConfirm: "پاس ورڈ بنائیں",
  sendDone: "{name} کے لاگ اِن کی معلومات",
  sendHint: "یہ صرف ابھی دکھے گا۔ WhatsApp پر بھیجیں یا کاپی کریں۔ بعد میں دوبارہ بھیجنے کے لیے نیا پاس ورڈ بنائیں۔",
  sendWhatsapp: "WhatsApp پر بھیجیں",
  sendCopy: "میسج کاپی کریں",
  sendCopied: "کاپی ہو گیا",
  sendClose: "ہو گیا",
  sendUsername: "یوزر نیم (موبائل)",
  sendPasswordLabel: "پاس ورڈ",
  errNoPhone: "ان کا موبائل نمبر محفوظ نہیں ہے، اس لیے پاس ورڈ ری سیٹ نہیں ہو سکتا۔ پہلے موبائل نمبر شامل کریں۔",
  errNoLogin: "ان کا لاگ اِن اکاؤنٹ نہیں ہے۔",
  errIsStaff: "یہ اسٹاف ہیں۔ اسٹاف کا پاس ورڈ مسجد ایڈمن یا پلیٹ فارم ایڈمن ری سیٹ کرتے ہیں۔",
  errNotAllowed: "آپ کو یہ کرنے کی اجازت نہیں ہے۔",
  statusNotChanged: "پاس ورڈ نہیں بدلا",
  statusLocked: "بند",
  statusChanged: "پاس ورڈ بن گیا",
  statusNoLogin: "لاگ اِن نہیں",
  passwordColumn: "پاس ورڈ",
};

export type PasswordKey = keyof typeof en;
export type PasswordText = Record<PasswordKey, string>;
export const PASSWORD_TEXT: Record<Locale, PasswordText> = { en, hi, ur };

export function passwordText(locale: Locale): PasswordText {
  return PASSWORD_TEXT[locale] ?? hi;
}

/** Strings for the language in the visitor's cookie (Hindi by default). */
export async function getPasswordText(): Promise<{ locale: Locale; p: PasswordText }> {
  const store = await cookies();
  const value = store.get("masjid_locale")?.value;
  const locale: Locale = isLocale(value) ? value : "hi";
  return { locale, p: passwordText(locale) };
}

export function fill(text: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), text);
}
