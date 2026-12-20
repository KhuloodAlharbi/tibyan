"""Offline contract tests for the shared Databricks serving client."""

import unittest
from dataclasses import fields
from unittest.mock import Mock, patch

import requests

from app.infrastructure import config
from app.infrastructure.dependencies import AppDependencies
from app.rag.embeddings import EMBEDDING_QUERY_INSTRUCTION, embed_query
from app.rag.models import HybridResult
from app.rag.retrieval.multi_query import multi_query_retrieve
from app.rag.retrieval.reranker import rerank
from app.rag.understanding.models import QueryOrigin, SearchQuery
from app.workflow import retrieve_regulations


class RerankerTests(unittest.TestCase):
    """Exercise ranking and both workflows with synthetic settings and responses."""

    def setUp(self) -> None:
        """Keep all requests and configuration lookups offline."""
        self.settings = {
            "DATABRICKS_HOST": "https://workspace.invalid/",
            "DATABRICKS_TOKEN": "mock",
            "EMBEDDING_ENDPOINT": "embed",
            "EMBEDDING_DIMS": "2",
        }
        environment = patch.object(config, "os")
        environment.start().getenv.side_effect = self.settings.get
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

    def test_batch_mapping_and_ranking(self) -> None:
        """Check request order, tie breaking, inclusive threshold and metadata."""
        self.response.json.return_value = {"predictions": [0, 0.8, 0.8, 1]}
        results = rerank("q", self.hits, 4, min_score=0.8, session=self.session)
        self.session.post.assert_called_once_with(
            "https://workspace.invalid/serving-endpoints/tibyan-qwen3-reranker/invocations",
            headers={"Authorization": "Bearer mock"},
            json={"dataframe_records": [
                {"query": "q", "passage": hit.chunk_text} for hit in self.hits
            ]},
            timeout=(10, 300), allow_redirects=False,
        )
        self.assertEqual(
            [(r.chunk_id, r.reranker_score, r.final_rank) for r in results],
            [("a", 1, 1), ("b", 0.8, 2), ("c", 0.8, 3)],
        )
        for result in results:
            for field in fields(HybridResult):
                self.assertEqual(getattr(result, field.name),
                                 getattr(self.hits[result.rank - 1], field.name))

    def test_chatbot_and_embedding_session(self) -> None:
        """Verify embedding normalization, shared session, endpoint override and Top-K."""
        self.settings["RERANKER_ENDPOINT"] = "other"
        self.response.json.side_effect = [
            {"data": [{"embedding": [3, 4]}]}, {"predictions": [0, 1, 0.2, 0.4]},
        ]
        self.assertEqual(embed_query("q", session=self.session), [0.6, 0.8])
        resources = AppDependencies(session=self.session, index=Mock())
        with patch("app.workflow.hybrid_search", return_value=self.hits) as search:
            results = retrieve_regulations("q", resources, 4, 4, 1)
        self.assertIs(search.call_args.kwargs["session"], self.session)
        self.assertEqual([r.chunk_id for r in results], ["c"])
        embedding, ranking = self.session.post.call_args_list
        self.assertEqual(embedding.kwargs["json"], {"input": [EMBEDDING_QUERY_INSTRUCTION + "q"]})
        self.assertEqual(embedding.kwargs["headers"], ranking.kwargs["headers"])
        self.assertTrue(ranking.args[0].endswith("/other/invocations"))

    def test_empty_or_invalid_limit(self) -> None:
        """Skip inference on empty input or invalid limits."""
        self.assertEqual(rerank("q", [], 1, session=self.session), [])
        with self.assertRaises(ValueError):
            rerank("q", self.hits, 0, session=self.session)
        self.session.post.assert_not_called()

    def test_invalid_responses(self) -> None:
        """Reject missing, extra, malformed and out-of-range scores."""
        invalid = [None, True, "0.5", [], {}, float("nan"), float("inf"), -0.1, 1.1]
        bodies = [None, [], {}, {"predictions": 1}, {"predictions": []},
                  {"predictions": [0, 1]}, *({"predictions": [v]} for v in invalid)]
        for body in bodies:
            with self.subTest(body=body), self.assertRaises(RuntimeError):
                self.response.json.return_value = body
                rerank("q", self.hits[:1], 1, session=self.session)
        self.response.json.side_effect = ValueError("provider detail")
        with self.assertRaisesRegex(RuntimeError, "^Invalid reranker response$"):
            rerank("q", self.hits, 1, session=self.session)

    def test_errors(self) -> None:
        """Expose status or failure category without provider diagnostics."""
        for status in (302, 401, 429, 503):
            self.response.status_code = status
            with self.assertRaisesRegex(RuntimeError, f"^Reranker endpoint returned HTTP {status}$"):
                rerank("q", self.hits, 1, session=self.session)
        self.response.json.assert_not_called()
        self.session.post.side_effect = requests.ConnectionError("provider detail")
        with self.assertRaisesRegex(RuntimeError, "^Reranker endpoint could not be reached$"):
            rerank("q", self.hits, 1, session=self.session)

    def test_compliance_failure_isolation(self) -> None:
        """Continue after one timeout and rank the next query independently."""
        origin = QueryOrigin(document_id="d", path="clause", clause_id="c")
        queries = {q: SearchQuery(query=q, origins=[origin]) for q in ("first", "next")}
        self.response.json.return_value = {"predictions": [0.95]}
        self.session.post.side_effect = [requests.Timeout("provider detail"), self.response]
        with patch("app.rag.retrieval.multi_query.hybrid_search", return_value=self.hits[:1]):
            failed, success = multi_query_retrieve(queries, 1, 1, 1, session=self.session)
        self.assertEqual(failed.error, "Reranking failed (RuntimeError)")
        self.assertEqual(failed.results, [])
        self.assertEqual(success.results[0].reranker_score, 0.95)
        self.assertEqual([call.kwargs["json"]["dataframe_records"][0]["query"]
                          for call in self.session.post.call_args_list], list(queries))
