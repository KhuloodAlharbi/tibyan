"""Offline checks: parallel documents, batched searches and reused results."""

import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import Mock, patch

import requests

from app import routes, workflow
from app.infrastructure import config
from app.infrastructure.dependencies import AppDependencies
from app.infrastructure.errors import DatabaseConnectionError, DatabaseQueryError, EndpointError
from app.infrastructure.metrics import collect_metrics, progress
from app.infrastructure.parallel import map_in_order
from app.llm.client import StructuredRequestError
from app.rag import embeddings
from app.rag.models import SearchResult
from app.rag.retrieval import multi_query
from app.rag.retrieval.hybrid import hybrid_search
from app.rag.understanding import query_builder, requirement_cache
from app.rag.understanding.models import (
    ClauseDraft, ClauseDrafts, Page, QueryBatch, QueryItem, QueryOrigin, RegulatoryRequirement,
    SearchQuery, SubmittedDocument,
)

SETTINGS = {
    "DATABRICKS_HOST": "https://workspace.invalid", "DATABRICKS_TOKEN": "mock",
    "EMBEDDING_ENDPOINT": "embed", "EMBEDDING_DIMS": "2",
    "LLM_API_KEY": "mock", "LLM_MODEL": "mock-model",
}


def chunk(key: str, rank: int = 1, score: float | None = None) -> SearchResult:
    return SearchResult(
        rank=rank, chunk_id=key, regulation_id="r", regulation_title_ar=None, article_label=None,
        article_number=None, page_start=1, page_end=1, official_source_url=None, version_status="current",
        chunk_text="text " + key, metadata={"k": key}, similarity_score=score,
    )


def requirement(key: str, text: str = "obligation") -> RegulatoryRequirement:
    return RegulatoryRequirement(
        requirement_id=key, text=f"{text} {key}", document_types=["contract"],
        source_text="quoted words", source_chunk_ids=["C1"],
    )


def document(key: str, kind: str = "contract") -> SubmittedDocument:
    return SubmittedDocument(
        document_id=key, document_type=kind, request_type="outsourcing",
        pages=[Page(page_number=1, content=f"page of {key}")],
    )


def origin(key: str) -> QueryOrigin:
    return QueryOrigin(document_id="d", path="clause", clause_id=key)


class Offline(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = dict(SETTINGS)
        environment = patch.object(config, "os")
        environment.start().getenv.side_effect = lambda name, default=None: self.settings.get(name, default)
        self.addCleanup(environment.stop)
        network = patch("requests.sessions.Session.request", side_effect=AssertionError("network"))
        network.start()
        self.addCleanup(network.stop)
        embeddings._vectors.clear()
        workflow._extractions.clear()
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)


class ParallelTests(Offline):
    def test_order_limit_context_and_failure(self) -> None:
        active, peak = [], []

        def work(item: int) -> int:
            active.append(item)
            peak.append(len(active))
            time.sleep(0.02 * (3 - item))
            progress("p", 1)
            active.remove(item)
            return item * 10

        with collect_metrics("REQ-1/v1") as metrics:
            progress("p", 0, 3)
            self.assertEqual(map_in_order(work, [0, 1, 2], 2), [0, 10, 20])
            self.assertEqual(routes.compliance_progress("REQ-1/v1"), {"phase": "p", "done": 3, "total": 3})
            self.assertEqual(metrics.progress, ("p", 3, 3))
        self.assertLessEqual(max(peak), 2)
        self.assertEqual(routes.compliance_progress("REQ-1/v1"), {"phase": None, "done": 0, "total": 0})
        with self.assertRaises(ZeroDivisionError):
            map_in_order(lambda n: 1 // n, [1, 0, 1], 2)

    def test_search_limit_keeps_a_connection_free(self) -> None:
        self.settings["COMPLIANCE_SEARCH_CONCURRENCY"] = "50"
        self.assertEqual(config.get_search_limits().concurrency, 4)
        self.settings["COMPLIANCE_SEARCH_CONCURRENCY"] = "0"
        with self.assertRaises(config.ConfigurationError):
            config.get_search_limits()


class EmbeddingTests(Offline):
    """The endpoint answers with a vector that identifies its input."""

    def setUp(self) -> None:
        super().setUp()
        self.calls: list[list[str]] = []
        self.refused: set[str] = set()
        patcher = patch.object(embeddings, "invoke_endpoint", side_effect=self.answer)
        patcher.start()
        self.addCleanup(patcher.stop)

    def answer(self, settings, body, **_):
        texts = [text.removeprefix(embeddings.EMBEDDING_QUERY_INSTRUCTION) for text in body["input"]]
        self.calls.append(texts)
        if self.refused & set(texts):
            raise EndpointError("Embedding", safe_code="HTTP_400")
        data = [{"index": i, "embedding": [float(ord(t[0])), 1.0]} for i, t in enumerate(texts)]
        return {"data": data[::-1]}

    def test_order_normalization_dedupe_and_reuse(self) -> None:
        a, b, again = embeddings.embed_queries(["a", "b", "a"])
        self.assertEqual(self.calls, [["a", "b"]])
        self.assertEqual(a, again)
        self.assertAlmostEqual(a[0] / a[1], ord("a"))
        self.assertAlmostEqual(sum(x * x for x in b), 1.0)
        self.assertEqual(embeddings.embed_queries(["b", "c"])[0], b)
        self.assertEqual(self.calls[1:], [["c"]])
        self.assertTrue(all(len(key) == 64 for key in embeddings._vectors._entries))
        self.settings["EMBEDDING_ENDPOINT"] = "other"
        embeddings.embed_queries(["b"])
        self.assertEqual(self.calls[2:], [["b"]])

    def test_a_refused_query_does_not_fail_its_batch(self) -> None:
        self.refused = {"c"}
        results = embeddings.embed_queries(["a", "b", "c", "d"])
        self.assertEqual([isinstance(r, Exception) for r in results], [False, False, True, False])
        self.refused = set()
        self.calls.clear()
        embeddings.embed_queries(["c"])
        self.assertEqual(self.calls, [["c"]])  # A failure is never remembered.

    def test_throttling_is_not_multiplied_and_bad_vectors_are_isolated(self) -> None:
        with patch.object(embeddings, "invoke_endpoint", side_effect=EndpointError("Embedding", safe_code="HTTP_429")) as call:
            self.assertTrue(all(isinstance(r, EndpointError) for r in embeddings.embed_queries(["x", "y"])))
            call.assert_called_once()
        wrong = {"data": [{"index": 0, "embedding": [1.0]}, {"index": 1, "embedding": [3, 4]}]}
        with patch.object(embeddings, "invoke_endpoint", return_value=wrong):
            bad, good = embeddings.embed_queries(["x", "y"])
        self.assertIsInstance(bad, ValueError)
        self.assertEqual(good, [0.6, 0.8])
        repeated = {"data": [{"index": 0, "embedding": [3, 4]}, {"index": 0, "embedding": [3, 4]}]}
        with patch.object(embeddings, "invoke_endpoint", return_value=repeated):
            self.assertTrue(all(isinstance(r, ValueError) for r in embeddings.embed_queries(["m", "n"])))


class SearchTests(Offline):
    """A fake corpus in which every vector ranks the passages differently."""

    ids = [f"K{i}" for i in range(8)]

    def matches(self, vectors, top_k, *, regulation_ids=None):
        return [
            [(self.ids[(int(v[0]) + i) % 8], 1 - i / 10) for i in range(top_k)] for v in vectors
        ]

    def keyword(self, query, top_k, index=None, regulation_ids=None):
        from app.rag.models import KeywordResult
        return [
            KeywordResult(**{**chunk(self.ids[(int(query[1:]) * 3 + i) % 8], i + 1).__dict__, "keyword_score": 1.0})
            for i in range(top_k)
        ]

    def search(self, count: int, **replaced):
        parts = {
            "embed_queries": lambda qs, session=None: [[float(q[1:]), 1.0] for q in qs],
            "semantic_matches": self.matches,
            "keyword_search": self.keyword,
            "fetch_chunks": lambda ids: [chunk(key) for key in ids],
        } | replaced
        queries = {f"Q{i}": SearchQuery(query=f"q{i}", origins=[origin(f"c{i}")]) for i in range(count)}
        with patch.multiple(multi_query, **parts):
            return multi_query.multi_query_retrieve(queries, 4, 4, 3, index=Mock(), new_session=Mock)

    def test_same_ranking_as_single_searches_in_input_order(self) -> None:
        self.settings["COMPLIANCE_SEARCH_BATCH_SIZE"] = "3"
        outcomes = self.search(10)
        self.assertEqual([o.query_id for o in outcomes], [f"Q{i}" for i in range(10)])
        module = "app.rag.retrieval.hybrid"
        for i, outcome in enumerate(outcomes):
            single = [
                chunk(key, rank, score)
                for rank, (key, score) in enumerate(self.matches([[float(i), 1.0]], 4)[0], 1)
            ]
            with patch(f"{module}.embed_query", return_value=[0.0]), \
                    patch(f"{module}.semantic_search", return_value=single), \
                    patch(f"{module}.keyword_search", return_value=self.keyword(f"q{i}", 4)):
                self.assertEqual(outcome.results, hybrid_search(f"q{i}", 4, 4, index=Mock())[:3])
            self.assertEqual(outcome.query.origins, [origin(f"c{i}")])

    def test_each_failure_belongs_to_its_query(self) -> None:
        def embed(queries, session=None):
            return [ValueError("private text") if q == "q1" else [float(q[1:]), 1.0] for q in queries]

        def matches(vectors, top_k, *, regulation_ids=None):
            if any(v[0] == 2 for v in vectors):
                raise DatabaseQueryError("sql")
            return self.matches(vectors, top_k)

        outcomes = self.search(4, embed_queries=embed, semantic_matches=matches)
        self.assertEqual([o.error for o in outcomes], [
            None, "Hybrid search failed (ValueError)", "Hybrid search failed (DatabaseQueryError)", None,
        ])
        self.assertEqual([len(o.results) for o in outcomes], [3, 0, 0, 3])

    def test_lost_database_fails_queries_not_the_run_and_withdrawn_passages_go(self) -> None:
        outcomes = self.search(2, fetch_chunks=Mock(side_effect=DatabaseConnectionError("x")))
        self.assertEqual({o.error for o in outcomes}, {"Hybrid search failed (DatabaseConnectionError)"})
        kept = self.search(1, fetch_chunks=lambda ids: [chunk(k) for k in ids if k != "K0"],
                           keyword_search=lambda *_, **__: [])
        self.assertEqual([h.chunk_id for h in kept[0].results], ["K1", "K2", "K3"])


class ReuseTests(Offline):
    def test_requirement_queries_are_reused_across_requests(self) -> None:
        batch = QueryBatch(items=[QueryItem(item_id="REQ-01", queries=["one"])])
        with patch.object(query_builder, "ask", return_value=batch) as ask:
            for key in ("doc-a", "doc-b"):
                queries, issues = query_builder.build_requirement_queries(
                    [requirement("REQ-01")], key, "contract", cache_dir=self.directory)
                self.assertEqual((queries[0].origins[0].document_id, issues), (key, []))
            self.assertEqual(ask.call_count, 1)
            query_builder.build_requirement_queries(
                [requirement("REQ-01", "changed")], "doc-a", "contract", cache_dir=self.directory)
            self.assertEqual(ask.call_count, 2)
        # Damaged or incomplete results are never served.
        for file in (self.directory / "queries").iterdir():
            file.write_text("{", encoding="utf-8")
        with patch.object(query_builder, "ask", return_value=QueryBatch(items=[])) as ask:
            for _ in range(2):
                queries, issues = query_builder.build_requirement_queries(
                    [requirement("REQ-01")], "d", "contract", cache_dir=self.directory)
                self.assertEqual([q.query for q in queries], ["obligation REQ-01"])
                self.assertEqual(issues, [])
            self.assertEqual(ask.call_count, 2)

    def test_requirements_follow_the_regulation_text(self) -> None:
        texts = {"C1": "The quoted words are here."}
        extracted = [[requirement("REQ-01")], []]
        with patch.object(requirement_cache, "fetch_regulation_chunks",
                          side_effect=lambda _: [SimpleNamespace(chunk_id=k, chunk_text=v) for k, v in texts.items()]), \
                patch.object(requirement_cache, "extract_requirements",
                             side_effect=lambda *_, **__: extracted) as extract:
            def read():
                return requirement_cache.get_requirements("R", cache_dir=self.directory)
            self.assertEqual(read(), read())
            self.assertEqual(extract.call_count, 1)
            # A file from before the digest existed is adopted while its quotes hold.
            path = next(self.directory.glob("*.json"))
            entry = requirement_cache._CacheEntry.model_validate_json(path.read_text(encoding="utf-8"))
            entry.source_digest = None
            path.write_text(entry.model_dump_json(), encoding="utf-8")
            read()
            self.assertEqual(extract.call_count, 1)
            texts["C1"] = "Amended."
            read()
            read()
            self.assertEqual(extract.call_count, 2)


class WorkflowTests(Offline):
    def setUp(self) -> None:
        super().setUp()
        self.resources = AppDependencies(session=Mock(spec=requests.Session), index=Mock(), cache_dir=self.directory)
        self.asked: list[str] = []
        self.broken: set[str] = set()

    def ask(self, schema, system, user, *, client=None, stage=None, retry_unusable_once=False):
        self.asked.append(stage)
        if stage in self.broken:
            raise StructuredRequestError("failed")
        if stage == "clause_extraction":
            if "page of a" in user:
                time.sleep(0.05)  # The first document finishes last.
            return ClauseDrafts(clauses=[ClauseDraft(text="shared", page_numbers=[1]),
                                         ClauseDraft(text=user[-6:], page_numbers=[1])])
        listing = user.split(":\n")[-1]
        ids = [part.split("]")[0] for part in listing.split("[")[1:]]
        return QueryBatch(items=[QueryItem(item_id=i, queries=[f"query {i[-2:]}"]) for i in ids])

    def run_all(self, documents):
        captured = {}

        def search(queries, *_, **__):
            captured.update(queries)
            from app.rag.models import QueryRetrieval
            return [QueryRetrieval(key, query, [], 0.0) for key, query in queries.items()]

        with patch("app.rag.understanding.clauses.ask", side_effect=self.ask), \
                patch.object(query_builder, "ask", side_effect=self.ask), \
                patch.object(workflow, "get_requirements", return_value=([requirement("REQ-01")], [])), \
                patch.object(workflow, "multi_query_retrieve", side_effect=search):
            return workflow.retrieve_compliance_evidence(documents, "R", self.resources, 4, 4, 2), captured

    def test_documents_keep_order_identity_and_every_origin(self) -> None:
        docs = [document("a"), document("b"), document("c", "practice_license")]
        parallel, queries = self.run_all(docs)
        self.assertEqual([d.document_id for d in parallel.documents], ["a", "b", "c"])
        for group in parallel.documents:
            self.assertTrue(all(c.clause_id.startswith(group.document_id) for c in group.clauses))
            for found in group.retrievals:
                self.assertEqual({o.document_id for o in found.query.origins}, {group.document_id})
        origins = [o for q in queries.values() for o in q.origins]
        self.assertEqual(len({(o.document_id, o.clause_id, o.requirement_id) for o in origins}), 8)
        self.assertLess(len(queries), len(origins))

        workflow._extractions.clear()
        self.settings["COMPLIANCE_DOCUMENT_CONCURRENCY"] = "1"
        self.assertEqual(self.run_all(docs), (parallel, queries))

    def test_extraction_is_reused_only_for_the_same_submission(self) -> None:
        first = self.run_all([document("a")])
        self.asked.clear()
        self.assertEqual(self.run_all([document("a")]), first)
        self.assertEqual(self.asked, [])
        self.run_all([document("other-request")])
        self.assertIn("clause_extraction", self.asked)
        changed = document("a")
        changed.pages[0].content = "new version"
        self.asked.clear()
        self.run_all([changed])
        self.assertIn("clause_extraction", self.asked)

    def test_failed_query_generation_still_searches_every_item(self) -> None:
        self.broken = {"clause_queries", "requirement_queries"}
        result, queries = self.run_all([document("a")])
        group = result.documents[0]
        self.assertEqual(group.issues, [
            query_builder.CLAUSE_QUERIES_FAILED, query_builder.REQUIREMENT_QUERIES_FAILED,
        ])
        self.assertEqual({q.query for q in queries.values()}, {"shared", "e of a", "obligation REQ-01"})
        self.broken = set()
        self.asked.clear()
        self.assertEqual(self.run_all([document("a")])[0].documents[0].issues, [])
        self.assertIn("clause_extraction", self.asked)


if __name__ == "__main__":
    unittest.main()
