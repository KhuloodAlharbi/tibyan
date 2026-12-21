// Tells a recommendation the analysis makes from one it reports. The writer may
// never advise or decide, but a submitted document may itself say "approval is
// recommended", and leaving that out or altering it would be unfaithful.

/** Advice to the reader. What a regulation requires may still say "should". */
const ADVICE = /نوصي|ننصح|ينصح|يوصى|\brecommend|\bwe (?:advise|suggest)\b/i;
/** A decision on the request, which only the officer makes */
const DECISION = new RegExp([
  "نوافق على الطلب", "نرفض الطلب",
  "(?:يجب|ينبغي|نقترح|نقرر|يمكن|تقرر) (?:قبول|رفض|اعتماد|الموافقة على) الطلب",
  "\\b(?:approve|reject) the (?:request|submission)\\b",
  "\\b(?:request|submission) (?:should|must|can|may) be (?:approved|rejected)\\b",
].join("|"), "i");
/** The writer speaking for itself: never a report of what a document says */
const OWN_VOICE = /نوصي|ننصح|نقترح|نقرر|نوافق|نرفض|\b(?:we|i)\b/i;

const AR_DOCUMENT = "(?:ال|لل|ل|ب)?(?:مستند|وثيقة|عقد|اتفاقية|تقييم (?:ال)?مخاطر|سجل (?:ال)?تجاري|ترخيص|لائحة)";
const EN_DOCUMENT = "(?:document|contract|agreement|(?:risk )?assessment report|risk assessment|commercial registration|licen[cs]e|regulation)";
/** Credits a document, anywhere in the sentence */
const CREDITED = new RegExp([
  `\\baccording to (?:the |its )?(?:submitted )?${EN_DOCUMENT}\\b`,
  `\\brecommend\\w* (?:by|in) the (?:submitted )?${EN_DOCUMENT}\\b`,
  `(?:وفقا?|بحسب|حسب|(?:ورد|جاء|ذكر|كما) في) ${AR_DOCUMENT}`,
].join("|"), "i");
/**
 * Credits a document only when it comes before the recommendation: "it is
 * recommended that the contract states..." is advice about the contract.
 */
const INTRODUCED = new RegExp([
  `\\b${EN_DOCUMENT} (?:itself |also )?(?:recommend|states?|says?|notes?|concludes?|indicates?|reports?)`,
  `${AR_DOCUMENT} (?:على )?(?:أن|إلى)`,
  `(?:يذكر|ذكر|يشير|أشار|يفيد|أفاد|ينص|يبين) ${AR_DOCUMENT}`,
].join("|"), "i");

/** Arabic vowel marks would hide a word from these patterns. */
const plain = (text: string) => text.replace(/\p{M}/gu, "");
const firstMatch = (text: string) => {
  const found = [ADVICE, DECISION].flatMap((pattern) => pattern.exec(text) ?? []);
  return found.length ? found.reduce((a, b) => (text.indexOf(a) <= text.indexOf(b) ? a : b)) : null;
};

/** Whether a text recommends something or decides on the request, in any voice. */
export const hasAdvice = (text: string) => firstMatch(plain(text)) !== null;

/**
 * Whether the writer's own prose advises or decides. A sentence is only a
 * report if the saved data says so too, and it credits the document.
 */
export function givesAdvice(prose: string, source: string): boolean {
  return plain(prose).split(/[.!?؟\n]/).some((sentence) => {
    const advice = firstMatch(sentence);
    if (!advice) return false;
    if (OWN_VOICE.test(sentence) || !hasAdvice(source)) return true;
    const upToAdvice = sentence.slice(0, sentence.indexOf(advice) + advice.length);
    return !CREDITED.test(sentence) && !INTRODUCED.test(upToAdvice);
  });
}
