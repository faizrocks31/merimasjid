import type { Locale } from "@/i18n/config";

/**
 * Plain-language section titles and one-line hints for the collection
 * (definition) form in Settings. Merged into the page's `labels`.
 */
const en: Record<string, string> = {
  cfSection1: "What are you collecting?",
  cfSection2: "How much and when?",
  cfSection3: "Who pays?",
  cfSection4: "Where does the money go?",
  cfHintName: "For example: Monthly Chanda, Eid Fund.",
  cfHintDescription: "Optional. A note for the admins.",
  cfHintBase: "The main group of this collection. Used in reports.",
  cfHintSub: "A finer type inside the group.",
  cfHintActive: "Switch off to stop using this collection. Old records stay.",
  cfHintFrequency: "How often dues come: every month, every year, or only for an event.",
  cfHintAmountType: "Fixed: the same amount for everyone. Variable: each person pays their own amount.",
  cfHintAmount: "Amount in ₹ for each member, for each period. Needed to generate dues.",
  cfHintDueGeneration: "Admin: you create the dues yourself on the Generate dues page. Automatic: the system creates them.",
  cfHintDonor: "Who can pay this: members only, outsiders (walk-ins) only, or both.",
  cfHintAssignment: "All eligible: every active member owes it. Selected: only the members you choose.",
  cfHintSettlement: "When a member pays, which due is settled first: the oldest, or any one chosen.",
  cfHintShowInPayment: "Show this collection on the Receive payment screen.",
  cfNext: "Next",
  cfBack: "Back",
  cfStepOf: "Step {n} of 4",
  cfSummary: "Please check before saving",
  cfErrRequired: "This is required.",
  cfErrAmount: "Enter an amount greater than 0.",
  cfAccount: "Money goes to",
};

const hi: Record<string, string> = {
  cfSection1: "क्या कलेक्ट करना है?",
  cfSection2: "कितना और कब?",
  cfSection3: "कौन देता है?",
  cfSection4: "पैसा कहाँ जाएगा?",
  cfHintName: "जैसे: मासिक चंदा, ईद फंड।",
  cfHintDescription: "ज़रूरी नहीं। एडमिन के लिए एक नोट।",
  cfHintBase: "इस कलेक्शन का मुख्य समूह। रिपोर्ट में काम आता है।",
  cfHintSub: "समूह के अंदर का बारीक प्रकार।",
  cfHintActive: "बंद करने पर यह कलेक्शन इस्तेमाल नहीं होगा। पुराना रिकॉर्ड रहेगा।",
  cfHintFrequency: "देय कितने समय में आता है: हर महीने, हर साल, या सिर्फ़ किसी इवेंट पर।",
  cfHintAmountType: "निश्चित: सबके लिए एक ही रकम। परिवर्तनशील: हर कोई अपनी रकम देता है।",
  cfHintAmount: "हर सदस्य के लिए, हर अवधि की रकम (₹ में)। देय बनाने के लिए ज़रूरी है।",
  cfHintDueGeneration: "एडमिन: आप देय अवधि बनाएँ पेज से खुद बनाते हैं। अपने-आप: सिस्टम बनाता है।",
  cfHintDonor: "कौन दे सकता है: सिर्फ़ सदस्य, सिर्फ़ बाहरी (वॉक-इन), या दोनों।",
  cfHintAssignment: "सभी पात्र: हर सक्रिय सदस्य पर बनेगा। चुने हुए: सिर्फ़ वही सदस्य जिन्हें आप चुनें।",
  cfHintSettlement: "सदस्य पैसा दे तो पहले कौन सा देय चुके: सबसे पुराना, या कोई भी चुना हुआ।",
  cfHintShowInPayment: "यह कलेक्शन भुगतान प्राप्त करें स्क्रीन में दिखाएँ।",
  cfNext: "आगे",
  cfBack: "पीछे",
  cfStepOf: "स्टेप {n} / 4",
  cfSummary: "सेव करने से पहले जाँच लें",
  cfErrRequired: "यह ज़रूरी है।",
  cfErrAmount: "0 से ज़्यादा रकम डालें।",
  cfAccount: "पैसा जाएगा",
};

const ur: Record<string, string> = {
  cfSection1: "کیا وصول کرنا ہے؟",
  cfSection2: "کتنا اور کب؟",
  cfSection3: "کون دیتا ہے؟",
  cfSection4: "پیسہ کہاں جائے گا؟",
  cfHintName: "جیسے: ماہانہ چندہ، عید فنڈ۔",
  cfHintDescription: "لازمی نہیں۔ ایڈمن کے لیے ایک نوٹ۔",
  cfHintBase: "اس کلیکشن کا بنیادی گروپ۔ رپورٹ میں کام آتا ہے۔",
  cfHintSub: "گروپ کے اندر کی باریک قسم۔",
  cfHintActive: "بند کرنے پر یہ کلیکشن استعمال نہیں ہوگا۔ پرانا ریکارڈ رہے گا۔",
  cfHintFrequency: "واجب الادا کتنے وقفے سے آتا ہے: ہر مہینے، ہر سال، یا صرف کسی ایونٹ پر۔",
  cfHintAmountType: "مقررہ: سب کے لیے ایک ہی رقم۔ بدلنے والی: ہر کوئی اپنی رقم دیتا ہے۔",
  cfHintAmount: "ہر ممبر کے لیے، ہر مدت کی رقم (₹ میں)۔ واجبات بنانے کے لیے ضروری ہے۔",
  cfHintDueGeneration: "ایڈمن: آپ واجبات خود بناتے ہیں۔ خودکار: سسٹم بناتا ہے۔",
  cfHintDonor: "کون دے سکتا ہے: صرف ممبر، صرف باہر والے (واک اِن)، یا دونوں۔",
  cfHintAssignment: "تمام اہل: ہر فعال ممبر پر بنے گا۔ منتخب: صرف وہ ممبر جنہیں آپ چنیں۔",
  cfHintSettlement: "ممبر پیسہ دے تو پہلے کون سا واجب ادا ہو: سب سے پرانا، یا کوئی بھی چنا ہوا۔",
  cfHintShowInPayment: "یہ کلیکشن ادائیگی وصول کریں اسکرین میں دکھائیں۔",
  cfNext: "آگے",
  cfBack: "پیچھے",
  cfStepOf: "مرحلہ {n} / 4",
  cfSummary: "محفوظ کرنے سے پہلے جانچ لیں",
  cfErrRequired: "یہ ضروری ہے۔",
  cfErrAmount: "0 سے زیادہ رقم لکھیں۔",
  cfAccount: "پیسہ جائے گا",
};

export function collectionFormText(locale: Locale): Record<string, string> {
  return locale === "en" ? en : locale === "ur" ? ur : hi;
}
