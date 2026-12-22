"""Offline: an unclassified provider error is logged by class name only."""

import unittest
from unittest.mock import Mock, patch

from app.llm.client import StructuredRequestError, ask
from app.rag.understanding.models import ClauseDrafts


class WrappedFailure(Exception):
    """Stands in for a library error that is not in the allowed list."""


class Cause(Exception):
    """The lower-level error it was raised from."""


def failing_client() -> Mock:
    def invoke(*_args, **_kwargs):
        try:
            raise Cause("secret document text")
        except Cause as cause:
            raise WrappedFailure("provider body with secret document text") from cause

    client = Mock()
    client.with_structured_output.return_value.invoke.side_effect = invoke
    return client


class ErrorTypeTests(unittest.TestCase):
    def test_class_path_and_cause_are_logged_never_the_message(self):
        with patch("app.llm.client.event") as event, patch("app.infrastructure.retry.sleep"):
            with self.assertRaises(StructuredRequestError):
                ask(ClauseDrafts, "system", "user", client=failing_client(),
                    stage="clause_extraction", retry_unusable_once=True)
        calls = {call.args[1]: call.kwargs for call in event.call_args_list}
        expected = f"{__name__}.WrappedFailure<-{__name__}.Cause"
        self.assertEqual(calls["structured.retry"]["error_type"], expected)
        self.assertEqual(calls["structured.provider.failed"]["error_type"], expected)
        self.assertEqual(calls["structured.provider.failed"]["failure_class"], "OtherError")
        self.assertNotIn("secret", repr(event.call_args_list))



class WrapperClassTests(unittest.TestCase):
    def test_a_library_subclass_of_a_network_error_is_retried_as_one(self):
        import httpx
        import openai

        from app.llm.client import _safe_failure, _transient

        class LibraryConnectionError(openai.APIConnectionError):
            """Like langchain_openai's OpenAIConnectionError."""

        error = LibraryConnectionError(request=httpx.Request("POST", "http://llm.invalid/v1"))
        self.assertEqual(_safe_failure(error), ("APIConnectionError", None))
        self.assertEqual(_transient(error).code, "NETWORK")
        # A class with no known parent is still unclassified.
        self.assertEqual(_safe_failure(WrappedFailure("x"))[0], "OtherError")

if __name__ == "__main__":
    unittest.main()
