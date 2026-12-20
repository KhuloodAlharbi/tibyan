"""Offline contract checks for embeddings and hybrid retrieval workflows."""

import unittest
from unittest.mock import Mock, patch

import requests

from app.infrastructure import config
from app.infrastructure.dependencies import AppDependencies
from app.rag.embeddings import EMBEDDING_QUERY_INSTRUCTION, embed_query
from app.rag.models import HybridResult
from app.rag.retrieval.multi_query import multi_query_retrieve
from app.rag.understanding.models import QueryOrigin, SearchQuery
from app.schemas import ChatbotResponse
from app.workflow import retrieve_regulations


class RetrievalTests(unittest.TestCase):
    """Exercise hybrid ranking and both workflows with synthetic responses."""

    def setUp(self) -> None:
        """Keep all requests and configuration lookups offline."""
        settings = {
            "DATABRICKS_HOST": "https://workspace.invalid/",
            "DATABRICKS_TOKEN": "mock",
            "EMBEDDING_ENDPOINT": "embed",
            "EMBEDDING_DIMS": "2",
        }
        environment = patch.object(config, "os")
        environment.start().getenv.side_effect = settings.get
        self.addCleanup(environment.stop)
        network = patch("requests.sessions.Session.request", side_effect=AssertionError)
        network.start()
        self.addCleanup(network.stop)
        self.session = Mock(spec=requests.Session)
        self.response = self.session.post.return_value
        self.response.status_code = 200
        self.hits = [
            HybridResult(
                rank=i, chunk_id=key, chunk_text="text " + key,
                regulation_id="r", regulation_title_ar=None, article_label=None,
                article_number="2", page_start=i, page_end=i, official_source_url=None,
                version_status="current", metadata={"blocks": [i]}, keyword_rank=i,
                similarity_score=None, rrf_score=1 / (60 + i),
            )
            for i, key in enumerate("dcba", 1)
        ]

    def test_chatbot_and_embedding_session(self) -> None:
        """Verify chatbot Top-K follows fusion and preserves metadata."""
        self.response.json.return_value = {"data": [{"embedding": [3, 4]}]}
        self.assertEqual(embed_query("q", session=self.session), [0.6, 0.8])
        self.assertEqual(self.session.post.call_args.kwargs["json"], {
            "input": [EMBEDDING_QUERY_INSTRUCTION + "q"],
        })
        self.session.post.reset_mock()
        resources = AppDependencies(session=self.session, index=Mock())
        with patch("app.workflow.hybrid_search", return_value=self.hits) as search:
            results = retrieve_regulations("q", resources, 4, 4, 2)
        self.assertIs(search.call_args.kwargs["session"], self.session)
        self.assertEqual(results, self.hits[:2])
        response = ChatbotResponse.model_validate({"hits": results})
        self.assertEqual([hit.final_rank for hit in response.hits], [1, 2])
        self.assertEqual(response.hits[0].rrf_score, self.hits[0].rrf_score)
        self.assertEqual(response.hits[0].metadata, self.hits[0].metadata)
        self.session.post.assert_not_called()

    def test_empty_or_invalid_limit(self) -> None:
        """Keep empty results empty and reject invalid final limits."""
        resources = AppDependencies(session=self.session, index=Mock())
        with patch("app.workflow.hybrid_search", return_value=[]) as search:
            self.assertEqual(retrieve_regulations("q", resources, 4, 4, 1), [])
            with self.assertRaises(ValueError):
                retrieve_regulations("q", resources, 4, 4, 0)
            search.assert_called_once()
        self.session.post.assert_not_called()

    def test_compliance_failure_isolation(self) -> None:
        """Continue after a failed search and select the next query's Top-K."""
        origin = QueryOrigin(document_id="d", path="clause", clause_id="c")
        queries = {q: SearchQuery(query=q, origins=[origin]) for q in ("first", "next")}
        with patch("app.rag.retrieval.multi_query.hybrid_search", side_effect=[
            RuntimeError("provider detail"), self.hits,
        ]) as search:
            failed, success = multi_query_retrieve(queries, 4, 4, 2, session=self.session)
        self.assertEqual(failed.error, "Hybrid search failed (RuntimeError)")
        self.assertEqual(failed.results, [])
        self.assertEqual(success.results, self.hits[:2])
        self.assertEqual([hit.final_rank for hit in success.results], [1, 2])
        self.assertEqual([call.args[0] for call in search.call_args_list], list(queries))
        self.session.post.assert_not_called()
