// Rewrites the officer's question in the regulations' own words before
// searching. People write "ساما" and "جوهرية"; the rules say "المؤسسة" and
// "أساسية", so a search on the question alone can miss the right article.

import "server-only";

import { chatJson, parseJson } from "./llm";

const SYSTEM = `You write search queries for a knowledge base of Saudi financial-sector regulations (SAMA rules and frameworks, and the Personal Data Protection Law, in Arabic).
Rewrite the user's question as 2 short Arabic search queries that use the wording these regulations use. For example:
- SAMA / ساما / البنك المركزي -> "المؤسسة" or "البنك المركزي السعودي"
- جوهري / مهم / حرج -> "أساسية"
- إبلاغ / إخطار -> "إشعار" or "الحصول على عدم ممانعة"
- outsourcing / تعهيد -> "إسناد المهام إلى طرف ثالث"
Keep the question's specific subject, parties and conditions. Don't add article numbers or regulation names that aren't in the question.
Return JSON only: {"queries": ["...", "..."]}`;

/** Up to 2 extra queries. Empty if the model fails: search goes on without. */
export async function rewriteQuestion(
  question: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const reply = parseJson(
      await chatJson(
        [
          { role: "system", content: SYSTEM },
          { role: "user", content: question },
        ],
        signal,
      ),
    );
    const queries = Array.isArray(reply.queries) ? reply.queries : [];
    return queries
      .filter((q): q is string => typeof q === "string" && q.trim() !== "")
      .map((q) => q.trim().slice(0, 500))
      .filter((q) => q !== question.trim())
      .slice(0, 2);
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error(
      "[qa] rewrite failed:",
      error instanceof Error ? error.message : "unknown",
    );
    return [];
  }
}
