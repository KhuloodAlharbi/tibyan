"""Offline tests: requirements that name articles by number are expanded."""
import unittest
from unittest.mock import patch

from app.rag.understanding.models import RegulatoryRequirement
from app.rag.understanding.references import expand_references, referenced_numbers, split_paragraphs

RULES = "R-RULES"
TITLE = "تعليمات إسناد المهام إلى طرف ثالث"


def row(chunk_id, section, text, regulation_id=RULES, title=TITLE):
    return {"chunk_id": chunk_id, "regulation_id": regulation_id, "regulation_title_ar": title,
            "article_number": section, "chunk_text": text}


# Made-up text with the real document's shape: numbered paragraphs inside
# lettered sections, one section split over two chunks.
CHUNKS = [
    row("A", "ا", "## أ) معلومات عامة\n١- يطبق هذا على البنوك.\n٢- تسري من تاريخه."),
    row("SUB", None, "٢- خدمات مستلمة\nقائمة فرعية لا تعد فقرة."),
    row("T1", "ط", "## ط) الترتيبات التعاقدية\n٣- يجب أن يحدد العقد نطاق الخدمة.\n٤- يجب أن يتيح العقد التدقيق\nبما يشمل"),
    row("T2", "ط", "الوصول إلى السجلات.\n٥- يجب تحديد شروط الإنهاء."),
    row("Y", "ي", "## ي) الإسناد الأساسي\n٦- يجب إعداد خطة بديلة."),
    row("OTHER", "1", "١- فقرة في لائحة أخرى.", regulation_id="R-OTHER", title="لائحة أخرى"),
]
PARENT = RegulatoryRequirement(
    requirement_id="REQ-03", document_types=["contract"], source_text="", source_chunk_ids=["DOC"],
    text=f"يجب تقديم مسودة العقد، مشتملة كحد أدنى ما ورد في المواد (٣، ٤، ٥، ٦) من {TITLE}.",
)


class ReferenceTests(unittest.TestCase):
    def test_numbers_lists_pairs_and_ranges(self):
        self.assertEqual(referenced_numbers("المواد (١٨، ١٩، ٢٠) من")[0][0], [18, 19, 20])
        self.assertEqual(referenced_numbers("المادتين ١٨ و١٩")[0][0], [18, 19])
        self.assertEqual(referenced_numbers("المواد من ١٨ إلى ٢٤")[0][0], list(range(18, 25)))
        self.assertEqual(referenced_numbers("المادة (7)")[0][0], [7])
        self.assertEqual(referenced_numbers("يجب تقديم تقييم شامل للمخاطر"), [])

    def test_paragraphs_follow_the_main_sequence_and_run_across_chunks(self):
        paragraphs = split_paragraphs([c for c in CHUNKS if c["regulation_id"] == RULES])
        self.assertEqual(sorted(paragraphs), [1, 2, 3, 4, 5, 6])
        # The sub-list "٢-" is not paragraph 2.
        self.assertEqual(paragraphs[2].chunk_ids, ["A"])
        # Paragraph 4 continues into the next chunk of the same section.
        self.assertEqual(paragraphs[4].chunk_ids, ["T1", "T2"])
        self.assertIn("الوصول إلى السجلات", paragraphs[4].text)
        self.assertEqual(paragraphs[6].chunk_ids, ["Y"])

    def test_each_referenced_paragraph_becomes_its_own_requirement(self):
        with patch("app.rag.understanding.references.event") as event:
            expanded, issues = expand_references([PARENT], CHUNKS)
        self.assertEqual(issues, [])
        self.assertEqual([r.requirement_id for r in expanded], ["REQ-03", "REQ-03.3", "REQ-03.4", "REQ-03.5", "REQ-03.6"])
        child = expanded[2]
        self.assertEqual(child.document_types, ["contract"])
        self.assertEqual(child.source_chunk_ids, ["T1", "T2"])
        self.assertTrue(child.source_text.startswith("٤- يجب أن يتيح العقد التدقيق"))
        # The source text is the regulation's own wording, word for word.
        joined = " ".join(c["chunk_text"] for c in CHUNKS if c["chunk_id"] in child.source_chunk_ids)
        self.assertEqual(" ".join(joined.split()).count(" ".join(child.source_text.split()[:6])), 1)
        self.assertIn("(المادة ٤)", child.text)
        event.assert_called_once_with("rag", "requirement.references.expanded", references=1, paragraphs=4, unresolved=0)

    def test_unknown_numbers_and_unnamed_regulations_are_issues_never_guesses(self):
        missing = PARENT.model_copy(update={"text": f"ما ورد في المواد (٥، ٩٩) من {TITLE}"})
        unnamed = PARENT.model_copy(update={"requirement_id": "REQ-07", "text": "وفق المادة (٥) أعلاه"})
        expanded, issues = expand_references([missing, unnamed], CHUNKS)
        self.assertEqual([r.requirement_id for r in expanded], ["REQ-03", "REQ-03.5", "REQ-07"])
        self.assertEqual(issues, ["REFERENCED_PARAGRAPH_NOT_FOUND:REQ-03:99", "REFERENCE_REGULATION_UNRESOLVED:REQ-07"])

    def test_paragraphs_are_read_only_from_the_named_regulation(self):
        other = PARENT.model_copy(update={"text": "ما ورد في المادة (١) من لائحة أخرى"})
        expanded, _ = expand_references([other], CHUNKS)
        self.assertEqual(expanded[1].source_chunk_ids, ["OTHER"])

    def test_requirements_without_references_are_unchanged(self):
        plain = PARENT.model_copy(update={"text": "يجب تقديم تقييم شامل للمخاطر"})
        self.assertEqual(expand_references([plain], CHUNKS), ([plain], []))


if __name__ == "__main__":
    unittest.main()
