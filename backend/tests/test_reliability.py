"""Offline checks for bounded retries, failure codes and per-stage metrics."""

import json
import os
import time
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

import httpx
import psycopg
import requests
from psycopg_pool import ConnectionPool, PoolTimeout

from app.infrastructure import database, retry
from app.infrastructure.config import EmbeddingSettings
from app.infrastructure.databricks import invoke_endpoint
from app.infrastructure.errors import DatabaseConnectionError, DatabaseQueryError, EndpointError
from app.infrastructure.events import open_logs
from app.infrastructure.metrics import collect_metrics
from app.llm.client import StructuredRequestError, ask
from app.rag.understanding.models import ClauseDrafts

SECRET = "confidential clause text"


class ReliabilityTests(unittest.TestCase):
    def setUp(self) -> None:
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        logs = open_logs(self.directory)
        logs.__enter__()
        self.addCleanup(logs.__exit__, None, None, None)
        waits = patch.object(retry, "sleep")
        self.sleep = waits.start()
        self.addCleanup(waits.stop)

    def log(self, name: str) -> str:
        return (self.directory / f"{name}.log").read_text(encoding="utf-8")

    # ---- database -------------------------------------------------------

    def test_lost_connection_retries_only_the_read_and_logs_the_driver_code(self) -> None:
        reads = Mock(side_effect=[psycopg.errors.AdminShutdown("host detail"), [{"a": 1}]])
        pool = Mock()
        with patch.object(database, "_read", reads), patch.object(database, "_pool", pool):
            with collect_metrics("REQ-001/v2") as metrics:
                self.assertEqual(database.fetch_all("SELECT 1"), [{"a": 1}])
        self.assertEqual(reads.call_count, 2)
        pool.check.assert_called_once()
        self.assertEqual(metrics.stages["database"], {"retries": 1})
        self.assertIn("Retrying database read | Run REQ-001/v2 | Attempt 1 | Code 57P01", self.log("db"))
        self.assertNotIn("host detail", self.log("db"))

    def test_lost_connection_is_bounded_and_named_a_connection_error(self) -> None:
        reads = Mock(side_effect=psycopg.OperationalError("server closed the connection"))
        with patch.object(database, "_read", reads), self.assertRaises(DatabaseConnectionError) as caught:
            database.fetch_all("SELECT 1")
        self.assertEqual(reads.call_count, 3)
        self.assertEqual(caught.exception.safe_code, "CONNECTION_LOST")

    def test_permanent_database_failures_are_not_retried(self) -> None:
        for error, expected in (
            (psycopg.errors.SyntaxError("sql"), DatabaseQueryError),
            (psycopg.errors.InsufficientPrivilege("table"), DatabaseQueryError),
            (PoolTimeout("busy"), DatabaseConnectionError),
        ):
            reads = Mock(side_effect=error)
            with self.subTest(type(error).__name__), patch.object(database, "_read", reads):
                with self.assertRaises(expected):
                    database.fetch_all("SELECT 1")
                self.assertEqual(reads.call_count, 1)
        self.assertIn("Code 42501", self.log("db"))

    @unittest.skipUnless(os.getenv("TIBYAN_TEST_PGPORT"), "needs the throwaway PostgreSQL")
    def test_real_connections_cut_by_the_server_recover(self) -> None:
        self.sleep.side_effect = time.sleep
        options = {"host": "127.0.0.1", "port": int(os.environ["TIBYAN_TEST_PGPORT"]),
                   "user": "postgres", "dbname": "postgres"}
        kwargs = {**options, "application_name": "tibyan_cut_test"}
        with ConnectionPool(connection_class=database._ReadOnlyConnection, kwargs=kwargs,
                            min_size=3, max_size=5, open=True) as pool:
            pool.wait()
            with patch.object(database, "_pool", pool):
                database.fetch_all("SELECT 1 AS a")
                with psycopg.connect(**options, autocommit=True) as admin:
                    admin.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity"
                                  " WHERE application_name = 'tibyan_cut_test'")
                time.sleep(0.2)
                self.assertEqual(database.fetch_all("SELECT 1 AS a"), [{"a": 1}])
                with self.assertRaises(DatabaseQueryError):  # still read-only
                    database.fetch_all("CREATE TABLE nope (id int)")
        self.assertEqual(self.log("db").count("Retrying database read"), 1)

    # ---- embedding endpoint ---------------------------------------------

    def call_endpoint(self, *outcomes: object) -> tuple[Mock, object]:
        session = Mock(spec=requests.Session)
        session.post.side_effect = outcomes
        settings = EmbeddingSettings(host="h.invalid", token="t", endpoint="e", dimensions=2)
        try:
            result = invoke_endpoint(settings, {}, session=session, timeout=1, operation="Embedding")
        except Exception as exc:
            result = exc
        return session, result

    @staticmethod
    def http(status: int, **headers: str) -> Mock:
        return Mock(status_code=status, headers={k.replace("_", "-"): v for k, v in headers.items()},
                    json=Mock(return_value={"ok": 1}))

    def test_endpoint_retries_throttling_and_honours_retry_after(self) -> None:
        session, result = self.call_endpoint(self.http(429, Retry_After="4"), requests.ConnectionError(), self.http(200))
        self.assertEqual(result, {"ok": 1})
        self.assertEqual(session.post.call_count, 3)
        self.assertEqual([call.args[0] for call in self.sleep.call_args_list], [4.0, 2.0])

    def test_endpoint_stops_on_permanent_long_wait_or_repeated_timeout(self) -> None:
        for outcomes, calls, code in (
            ([self.http(401)], 1, "HTTP_401"),
            ([self.http(429, Retry_After="3600")], 1, "HTTP_429"),
            ([requests.Timeout()] * 4, 2, "TIMEOUT"),
            ([self.http(503)] * 4, 3, "HTTP_503"),
        ):
            with self.subTest(code):
                session, result = self.call_endpoint(*outcomes)
                self.assertIsInstance(result, EndpointError)
                self.assertEqual((session.post.call_count, result.safe_code), (calls, code))

    # ---- structured model calls -----------------------------------------

    def ask_with(self, *responses: httpx.Response) -> tuple[list, object, dict]:
        from langchain_openai import ChatOpenAI

        pending, sent = list(responses), []

        def answer(request: httpx.Request) -> httpx.Response:
            sent.append(request)
            return pending.pop(0)

        client = ChatOpenAI(model="fake", api_key="test-only", base_url="http://llm.invalid/v1", max_retries=0,
                            http_client=httpx.Client(transport=httpx.MockTransport(answer)))
        with collect_metrics("REQ-001/v1") as metrics:
            try:
                result = ask(ClauseDrafts, "system prompt", SECRET, client=client, stage="clause_extraction")
            except StructuredRequestError as exc:
                result = exc
        return sent, result, metrics.stages.get("clause_extraction", {})

    @staticmethod
    def completion(content: str) -> httpx.Response:
        return httpx.Response(200, json={
            "id": "x", "object": "chat.completion", "created": 0, "model": "fake",
            "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": content}}],
            "usage": {"prompt_tokens": 120, "completion_tokens": 30, "total_tokens": 150},
        })

    def test_model_retry_counts_calls_and_tokens_without_logging_text(self) -> None:
        good = self.completion(json.dumps({"clauses": [{"text": SECRET, "page_numbers": [1]}]}))
        sent, result, totals = self.ask_with(httpx.Response(503, json={}), good)
        self.assertEqual(result.clauses[0].text, SECRET)
        self.assertEqual(len(sent), 2)
        self.assertEqual({k: totals[k] for k in ("calls", "retries", "input_tokens", "output_tokens")},
                         {"calls": 2, "retries": 1, "input_tokens": 120, "output_tokens": 30})
        self.assertIn("Input tokens 120 | Output tokens 30 | Items 1", self.log("llm"))
        for hidden in (SECRET, "system prompt", "test-only"):
            self.assertNotIn(hidden, self.log("llm"))

    def test_unusable_output_and_permanent_errors_are_not_retried(self) -> None:
        quota = httpx.Response(429, json={"error": {"code": "insufficient_quota", "message": "m"}})
        for response, code in ((self.completion("not json"), "INVALID_OUTPUT"),
                               (httpx.Response(401, json={}), "PERMANENT"), (quota, "PERMANENT")):
            with self.subTest(code):
                sent, result, totals = self.ask_with(response)
                self.assertIsInstance(result, StructuredRequestError)
                self.assertEqual((len(sent), result.safe_code, totals["failed"]), (1, code, 1))

    # ---- metrics --------------------------------------------------------

    def test_a_malformed_run_label_is_ignored(self) -> None:
        with collect_metrics("REQ-1\nforged line/v1") as metrics:
            metrics.add("search", queries=2)
        self.assertNotIn("forged", self.log("rag"))
        self.assertIn("Compliance stage total | Stage search | Queries 2", self.log("rag"))

    def test_the_route_returns_totals_in_a_header(self) -> None:
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        from app import routes
        from app.infrastructure.metrics import METRICS_HEADER, RUN_HEADER, record
        from app.rag.models import ComplianceRetrieval

        def work(**_: object) -> ComplianceRetrieval:
            record("search", queries=3)
            return ComplianceRetrieval("R", [], [], [])

        app = FastAPI()
        app.include_router(routes.router)
        app.state.resources = Mock()
        kinds = ("contract", "risk_assessment", "commercial_registration", "practice_license")
        documents = [Mock(document_id=kind) for kind in kinds]
        body = {"regulation_id": "R", "semantic_k": 1, "keyword_k": 1, "top_k": 1, "regulation_ids": None,
                "documents": {k: f"processed/requests/submitted_documents/REQ-1/{k}/pages.jsonl" for k in kinds}}
        with patch.object(routes.workflow, "load_outsourcing_documents", return_value=documents), \
             patch.object(routes.workflow, "retrieve_compliance_evidence", side_effect=work), \
             patch.object(routes, "_blob_urls", return_value={}):
            response = TestClient(app).post("/compliance/retrieve", json=body, headers={RUN_HEADER: "REQ-1/v3"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(json.loads(response.headers[METRICS_HEADER]), {"search": {"queries": 3}})
        self.assertNotIn("metrics", response.json())
        self.assertIn("Run REQ-1/v3 | Stage search", self.log("rag"))
