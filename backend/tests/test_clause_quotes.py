"""Offline tests: provision quotations are located on their pages by code."""
import unittest
from unittest.mock import patch

from app.llm.prompts import CLAUSE_PROMPT
from app.rag.understanding.arabic_match import find_span, fold_arabic
from app.rag.understanding.clauses import extract_clauses
from app.rag.understanding.models import ClauseDrafts, SubmittedDocument
from app.schemas import ClauseResponse

PAGE = "ويجوزُ لمقدمِ الخدمة رفضُ الطلب لأسبابٍ تجارية. تحفظ البيانات في الرياض."


class ArabicMatchTests(unittest.TestCase):
    def test_folding_ignores_marks_letter_forms_and_digits(self):
        self.assertEqual(fold_arabic("أإآ ى ة ١٢")[0], "ااا ي ه 12")
        self.assertEqual(fold_arabic("الخدمـــة،  ")[0], "الخدمه")

    def test_span_is_the_page_text_despite_diacritics_and_an_attached_waw(self):
        span = find_span(PAGE, "يجوز لمقدم الخدمة رفض الطلب لأسباب تجارية")
        self.assertIsNotNone(span)
        self.assertIn(span, PAGE)
        self.assertTrue(span.startswith("يجوزُ"))

    def test_whole_words_only_and_absent_text(self):
        self.assertIsNone(find_span("الخدمات متاحة", "الخدمة"))
        self.assertIsNone(find_span(PAGE, "يجوز لمقدم الخدمة قبول الطلب"))
        self.assertIsNone(find_span(PAGE, "  "))

    def test_matches_the_typescript_matcher_on_punctuation(self):
        # Same case as backend/tests/compliance-accuracy.test.mjs.
        self.assertEqual(find_span("قال: «النص»، ثم.", "النص ثم"), "النص»، ثم")


class ClauseQuoteTests(unittest.TestCase):
    def extract(self, *drafts, pages=None):
        doc = SubmittedDocument(document_id="D", document_type="contract", request_type="outsourcing",
                                pages=pages or [{"page_number": 1, "content": PAGE}])
        with patch("app.rag.understanding.clauses.ask", return_value=ClauseDrafts(clauses=list(drafts))), \
                patch("app.rag.understanding.clauses.event") as event:
            clauses, issues, _ = extract_clauses(doc)
        return clauses, issues, event

    def test_a_quote_found_on_its_page_is_stored_as_the_page_text(self):
        clauses, issues, event = self.extract({
            "text": "The provider may refuse for commercial reasons",
            "quote": "يجوز لمقدم الخدمة رفض الطلب لأسباب تجارية",
            "context": "  Clause 4:\n Refusal ", "kind": "right", "page_numbers": [1],
        })
        self.assertEqual(issues, [])
        self.assertIn(clauses[0].quote, PAGE)
        self.assertEqual(clauses[0].context, "Clause 4: Refusal")
        event.assert_any_call("llm", "clause.quote.checked", found=1, not_found=0, absent=0)

    def test_a_quote_not_on_the_page_is_dropped_and_the_statement_kept(self):
        clauses, _, event = self.extract(
            {"text": "Customers may cancel at any time", "quote": "يحق للعميل الإلغاء في أي وقت",
             "kind": "right", "page_numbers": [1]},
            {"text": "Data stays in Riyadh", "kind": "control", "page_numbers": [1]},
        )
        self.assertEqual([c.quote for c in clauses], [None, None])
        self.assertEqual([c.context for c in clauses], [None, None])
        self.assertEqual(clauses[0].text, "Customers may cancel at any time")
        event.assert_any_call("llm", "clause.quote.checked", found=0, not_found=1, absent=1)

    def test_a_quote_on_its_second_cited_page_is_found(self):
        pages = [{"page_number": 1, "content": "مقدمة العقد"}, {"page_number": 2, "content": PAGE}]
        clauses, _, _ = self.extract({"text": "Data location", "quote": "تحفظ البيانات في الرياض",
                                      "kind": "control", "page_numbers": [1, 2]}, pages=pages)
        self.assertEqual(clauses[0].quote, "تحفظ البيانات في الرياض")

    def test_the_service_response_carries_quote_and_context(self):
        clauses, _, _ = self.extract({"text": "Data location", "quote": "تحفظ البيانات في الرياض",
                                      "context": "Clause 9", "kind": "control", "page_numbers": [1]})
        response = ClauseResponse.model_validate(clauses[0]).model_dump()
        self.assertEqual(response["quote"], "تحفظ البيانات في الرياض")
        self.assertEqual(response["context"], "Clause 9")

    def test_the_service_response_carries_the_kept_kind(self):
        # The agent reads the kind to decide which statements its checks read instead.
        clauses, _, _ = self.extract(
            {"text": "Licensed activity: technical services", "kind": "Licence_Scope", "page_numbers": [1]},
            {"text": "Data stays in Riyadh", "page_numbers": [1]},
        )
        kinds = [ClauseResponse.model_validate(c).model_dump()["kind"] for c in clauses]
        self.assertEqual(kinds, ["licence_scope", None])

    def test_the_prompt_asks_for_whole_provisions_with_their_exceptions(self):
        for phrase in ("quote:", "context:", "conditions, exceptions and qualifiers", "table row"):
            self.assertIn(phrase, CLAUSE_PROMPT)
        self.assertNotIn("paraphrasing is allowed", CLAUSE_PROMPT)


if __name__ == "__main__":
    unittest.main()
