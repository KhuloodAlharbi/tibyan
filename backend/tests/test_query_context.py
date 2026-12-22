"""Offline: statement context reaches its query; deferred requirements get a discovery query."""
import unittest
from unittest.mock import patch

from app.llm.prompts import REQUIREMENT_QUERY_PROMPT
from app.rag.understanding.models import Clause, QueryBatch
from app.rag.understanding.query_builder import build_clause_queries

CLAUSES = [
    Clause(clause_id="D-C01", text="يجوز رفضه لأسباب تجارية", page_number=1, context="البند 9: حق التدقيق"),
    Clause(clause_id="D-C02", text="تحفظ البيانات في الرياض", page_number=1),
]


class QueryContextTests(unittest.TestCase):
    def test_context_is_sent_to_the_query_generator(self):
        with patch("app.rag.understanding.query_builder.ask", return_value=QueryBatch(items=[])) as ask:
            build_clause_queries(CLAUSES, "D", "contract", "outsourcing")
        user = ask.call_args.args[2]
        self.assertIn("[D-C01]\nيجوز رفضه لأسباب تجارية\nContext: البند 9: حق التدقيق", user)
        # No empty context line for a statement without one.
        self.assertIn("[D-C02]\nتحفظ البيانات في الرياض", user)
        self.assertEqual(user.count("Context:"), 1)

    def test_a_statement_left_out_is_searched_with_its_context(self):
        with patch("app.rag.understanding.query_builder.ask", return_value=QueryBatch(items=[])):
            queries, _ = build_clause_queries(CLAUSES, "D", "contract", "outsourcing")
        texts = {q.origins[0].clause_id: q.query for q in queries}
        self.assertEqual(texts["D-C01"], "البند 9: حق التدقيق: يجوز رفضه لأسباب تجارية")
        self.assertEqual(texts["D-C02"], "تحفظ البيانات في الرياض")

    def test_requirement_prompt_asks_one_discovery_query_for_deferred_requirements(self):
        self.assertIn("generate one discovery query", REQUIREMENT_QUERY_PROMPT)
        self.assertIn("Do not rephrase the original statement", REQUIREMENT_QUERY_PROMPT)
        self.assertIn("ما متطلبات الأمن السيبراني المتعلقة بإسناد المهام إلى طرف ثالث؟", REQUIREMENT_QUERY_PROMPT)


if __name__ == "__main__":
    unittest.main()
