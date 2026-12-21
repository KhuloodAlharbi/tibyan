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
            clauses, issues = extract_clauses(doc)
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
            clauses, issues = extract_clauses(doc)
        self.assertEqual(clauses, [])
        self.assertEqual(issues, ["CLAUSE_EXTRACTION_FAILED"])
