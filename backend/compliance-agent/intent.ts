// Typed requests for a report or solutions, matched by code (no model). They
// run the same actions as the buttons. Anything else is an ordinary question.

export type Command = "report" | "recommendations" | "unclear";

const POLITE = /^(?:(?:please|can you|could you|من فضلك|لو سمحت|ممكن)\s+)+/;
const VERB = /^(?:generate|create|make|prepare|produce|draft|suggest|propose|recommend|give me|show me|i need|i want|انشئ|اعد|اصدر|جهز|ولد|اقترح|قدم|اعطني|اريد|ابغى|اكتب)(?=\s|$)/;
const REPORT = /\breport\b|تقرير/;
const PLAN = /\b(?:solutions?|recommendations?|remediation)\b|حلول|توصيات|معالجة/;

export function commandOf(question: string): Command | null {
  const text = question.trim().toLowerCase()
    .replace(/[\u064B-\u0652]/g, "").replace(/[أإآ]/g, "ا")
    .replace(/[.!?؟]+$/, "").replace(POLITE, "");
  const report = REPORT.test(text);
  const plan = PLAN.test(text);
  if (text.length > 80 || (!report && !plan)) return null;
  if (VERB.test(text)) return report && plan ? "unclear" : report ? "report" : "recommendations";
  // Only a word or two naming one of them: ask which is meant.
  return text.split(/\s+/).length <= 2 ? "unclear" : null;
}

export function commandReply(command: Command, language: "ar" | "en", partial = false) {
  // A partial assessment has a draft report only, and no remediation yet.
  if (partial && command !== "unclear") {
    return {
      report: {
        en: 'This assessment is incomplete, so there is no final report. Use "Draft report (incomplete)" on the result above.',
        ar: "هذا التقييم غير مكتمل، فلا يوجد تقرير نهائي. استخدم «مسودة تقرير (غير مكتمل)» في نتيجة التقييم أعلاه.",
      },
      recommendations: {
        en: "Remediation solutions are blocked until the technical failures are resolved. Retry the assessment first.",
        ar: "حلول المعالجة متوقفة إلى أن تُعالج الأخطاء التقنية. أعد محاولة التقييم أولًا.",
      },
    }[command][language];
  }
  return {
    report: {
      en: "I'm preparing the compliance report. It appears on the assessment result above.",
      ar: "أعدّ تقرير الالتزام الآن، وسيظهر ضمن نتيجة التقييم أعلاه.",
    },
    recommendations: {
      en: "I'm drafting remediation solutions. They appear under the assessment result above for your review.",
      ar: "أعدّ مسودة حلول المعالجة، وستظهر أسفل نتيجة التقييم أعلاه لمراجعتك.",
    },
    unclear: {
      en: 'Do you want the compliance report or remediation solutions? Write "generate the report" or "suggest solutions".',
      ar: "هل تريد تقرير الالتزام أم حلول المعالجة؟ اكتب «أنشئ التقرير» أو «اقترح حلولاً».",
    },
  }[command][language];
}
