"""Offline tests of a bounded retry for failed structured clause extraction."""

import json
import unittest
from unittest.mock import Mock, patch

import httpx
from langchain_openai import ChatOpenAI

from app.infrastructure.metrics import collect_metrics
from app.llm.client import StructuredRequestError, ask
from app.rag.understanding.models import ClauseDrafts


class ClauseRetryTests(unittest.TestCase):
    @staticmethod
    def reply(content: str) -> httpx.Response:
        return httpx.Response(200, json={
            "id": "fake", "object": "chat.completion", "created": 0, "model": "fake",
            "choices": [{"index": 0, "finish_reason": "stop", "message": {
                "role": "assistant", "content": content,
            }}],
        })

    def ask_with(self, *responses: httpx.Response, enabled: bool = True):
        sent = []
        pending = list(responses)

        def answer(request: httpx.Request) -> httpx.Response:
            sent.append(request)
            return pending.pop(0)

        # MockTransport never sends a network request.
        with httpx.Client(transport=httpx.MockTransport(answer)) as http:
            client = ChatOpenAI(model="fake", api_key="test-only", base_url="http://llm.invalid/v1",
                                max_retries=0, http_client=http)
            with collect_metrics("REQ-001/v1") as metrics, patch("app.infrastructure.retry.sleep"):
                try:
                    result = ask(ClauseDrafts, "system", "test document", client=client,
                                 stage="clause_extraction", retry_unusable_once=enabled)
                except StructuredRequestError as exc:
                    result = exc
        return sent, result, metrics.stages["clause_extraction"]

    def test_malformed_reply_then_success(self):
        good = self.reply(json.dumps({"clauses": [{"text": "Test clause", "page_numbers": [1]}]}))
        sent, result, totals = self.ask_with(self.reply("not json"), good)
        self.assertIsInstance(result, ClauseDrafts)
        self.assertEqual((len(sent), totals["retries"]), (2, 1))

    def test_second_malformed_reply_stays_failed(self):
        sent, result, totals = self.ask_with(self.reply("not json"), self.reply("not json"))
        self.assertIsInstance(result, StructuredRequestError)
        self.assertEqual((len(sent), totals["retries"], totals["failed"]), (2, 1, 1))

    def test_other_stages_keep_default_policy(self):
        sent, result, totals = self.ask_with(self.reply("not json"), enabled=False)
        self.assertIsInstance(result, StructuredRequestError)
        self.assertEqual((len(sent), totals["failed"]), (1, 1))

    def test_auth_and_credit_errors_never_retry(self):
        quota = httpx.Response(429, json={"error": {"code": "insufficient_quota", "message": "test"}})
        for response in (httpx.Response(401, json={}), quota):
            sent, result, totals = self.ask_with(response)
            self.assertIsInstance(result, StructuredRequestError)
            self.assertEqual((len(sent), totals["failed"]), (1, 1))

    def test_unclassified_error_has_one_attempt_to_recover(self):
        class UnknownResponseError(Exception):
            pass

        client = Mock()
        invoke = client.with_structured_output.return_value.invoke
        invoke.side_effect = [UnknownResponseError("test"), UnknownResponseError("test")]
        with collect_metrics("REQ-001/v1") as metrics, patch("app.infrastructure.retry.sleep"):
            with self.assertRaises(StructuredRequestError) as result:
                ask(ClauseDrafts, "system", "test document", client=client,
                    stage="clause_extraction", retry_unusable_once=True)
        self.assertEqual(result.exception.safe_code, "UNCLASSIFIED")
        self.assertEqual(invoke.call_count, 2)
        self.assertEqual(metrics.stages["clause_extraction"]["retries"], 1)
