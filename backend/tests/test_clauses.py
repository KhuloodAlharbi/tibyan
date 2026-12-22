"""Offline tests for semantic document statements with source-page references."""
import unittest
from unittest.mock import patch

from app.llm.client import StructuredRequestError
from app.rag.understanding.clauses import extract_clauses
from app.rag.understanding.models import ClauseDrafts, QueryBatch, SubmittedDocument
from app.rag.understanding.query_builder import build_clause_queries
from app.schemas import ClauseResponse


class ClauseTests(unittest.TestCase):
    def test_paraphrase_and_multiple_pages_are_accepted_without_literal_match(self):
        doc = SubmittedDocument(document_id="D", document_type="risk_assessment", request_type="outsourcing", pages=[
            {"page_number": 1, "content": "Impact: severe"},
            {"page_number": 2, "content": "Likelihood: remote"},
        ])
        drafts = ClauseDrafts(clauses=[
            {"text": "High impact and low probability", "page_numbers": [1, 2, 1]},
            {"text": "Wrong page", "page_numbers": [99]},
            {"text": "   ", "page_numbers": [1]},
            {"text": "No page", "page_numbers": []},
        ])
        with patch("app.rag.understanding.clauses.ask", return_value=drafts):
            clauses, issues, skipped = extract_clauses(doc)
        self.assertEqual(skipped, {})
        self.assertEqual(len(clauses), 1)
        self.assertEqual(clauses[0].text, "High impact and low probability")
        self.assertEqual(clauses[0].page_numbers, [1, 2])
        self.assertEqual(clauses[0].page_number, 1)
        self.assertEqual(ClauseResponse.model_validate(clauses[0]).model_dump()["page_numbers"], [1, 2])
        self.assertEqual(len(issues), 3)
        # If the query generator omits this fact, it still gets a search.
        with patch("app.rag.understanding.query_builder.ask", return_value=QueryBatch(items=[])):
            queries, query_issues = build_clause_queries(clauses, "D", "risk_assessment", "outsourcing")
        self.assertEqual(queries[0].query, clauses[0].text)
        self.assertEqual(queries[0].origins[0].clause_id, clauses[0].clause_id)
        self.assertEqual(query_issues, [])

    def test_failed_model_call_is_recorded_as_a_document_issue(self):
        doc = SubmittedDocument(document_id="D", document_type="contract", request_type="outsourcing", pages=[
            {"page_number": 1, "content": "Duration: two years"},
        ])
        with patch("app.rag.understanding.clauses.ask", side_effect=StructuredRequestError("fake failure")):
            clauses, issues, skipped = extract_clauses(doc)
        self.assertEqual(clauses, [])
        self.assertEqual(issues, ["CLAUSE_EXTRACTION_FAILED"])
        self.assertEqual(skipped, {})

    def test_code_drops_only_non_reviewable_kinds_and_counts_them(self):
        doc = SubmittedDocument(document_id="D", document_type="contract", request_type="outsourcing", pages=[
            {"page_number": 1, "content": "Party details and terms"},
        ])
        drafts = ClauseDrafts(clauses=[
            {"text": "Provider keeps customer data confidential", "kind": "obligation", "page_numbers": [1]},
            {"text": "Company address: Riyadh", "kind": "identity", "page_numbers": [1]},
            {"text": "Founded in 2010", "kind": " Background ", "page_numbers": [1]},
            {"text": "Signed on 1/1/2026", "kind": "administrative", "page_numbers": [1]},
            {"text": "Second address line", "kind": "identity", "page_numbers": [1]},
            # Errors lean toward assessing: a missing or unknown label is kept.
            {"text": "Term: three years", "page_numbers": [1]},
            {"text": "Bank may audit", "kind": "something_new", "page_numbers": [1]},
            # Invalid pages are an issue whatever the label.
            {"text": "Ghost address", "kind": "identity", "page_numbers": [9]},
        ])
        with patch("app.rag.understanding.clauses.ask", return_value=drafts):
            clauses, issues, skipped = extract_clauses(doc)
        self.assertEqual([c.text for c in clauses],
                         ["Provider keeps customer data confidential", "Term: three years", "Bank may audit"])
        # Numbering stays continuous over the kept statements only.
        self.assertEqual([c.clause_id for c in clauses], ["D-C01", "D-C02", "D-C03"])
        self.assertEqual(skipped, {"identity": 2, "background": 1, "administrative": 1})
        self.assertEqual(len(issues), 1)
