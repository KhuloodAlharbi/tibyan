"""Provide structured LLM calls for extraction and query construction.

Part 6 of notebooks/01_core_retrieval.ipynb uses a shared ChatOpenAI client
and a response schema selected by the calling understanding function.
"""

from __future__ import annotations

from functools import cache
from time import perf_counter
from typing import TYPE_CHECKING, TypeVar

from pydantic import BaseModel

from ..infrastructure.events import event, operation
from ..infrastructure.config import LLM_TIMEOUT_SECONDS, get_llm_settings
from ..infrastructure.metrics import record
from ..infrastructure.retry import RETRYABLE_STATUSES, Transient, retry_after_seconds, with_retries

if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


ResponseModel = TypeVar("ResponseModel", bound=BaseModel)


class StructuredRequestError(RuntimeError):
    """A structured model operation failed; the message contains no response details."""

    def __init__(self, message: str, *, safe_code: str | None = None) -> None:
        super().__init__(message)
        self.safe_code = safe_code


_INVALID_OUTPUT = {"ValidationError", "OutputParserException", "LengthFinishReasonError",
                   "ContentFilterFinishReasonError", "JSONDecodeError", "APIResponseValidationError"}


def _safe_failure(exc: Exception) -> tuple[str, int | None]:
    # Never log exception messages, provider response bodies or request metadata.
    kind = type(exc).__name__
    allowed = {"BadRequestError", "AuthenticationError", "PermissionDeniedError",
               "RateLimitError", "APITimeoutError", "APIConnectionError", "InternalServerError",
               "ValidationError", "OutputParserException", "LengthFinishReasonError",
               "ContentFilterFinishReasonError", "TimeoutError", "JSONDecodeError",
               "APIResponseValidationError", "APIError", "ValueError", "TypeError",
               "AttributeError", "KeyError", "IndexError", "RuntimeError", "RemoteProtocolError"}
    status = getattr(exc, "status_code", None)
    if kind not in allowed:
        # A library's own subclass (e.g. langchain's OpenAIConnectionError of
        # openai.APIConnectionError) is classified as its nearest known parent.
        kind = next((cls.__name__ for cls in type(exc).__mro__ if cls.__name__ in allowed), "OtherError")
    return kind, status if type(status) is int and 100 <= status <= 599 else None


def _error_type(exc: BaseException) -> str:
    """Class path of an unclassified error and of its cause, for diagnosis.

    Only class names, which come from code, never the message or any data.
    Anything that is not a plain identifier path is dropped.

    Args:
        exc: The error that was not in the allowed list.

    Returns:
        For example ``httpx.ReadError<-ssl.SSLError``, at most 160 characters.
    """
    import re

    names: list[str] = []
    current: BaseException | None = exc
    while current is not None and len(names) < 3:
        cls = type(current)
        name = f"{cls.__module__}.{cls.__qualname__}"
        names.append(name if re.fullmatch(r"[A-Za-z_][\w.]*", name) else "unknown")
        current = current.__cause__ or current.__context__
    return "<-".join(names)[:160]


def _transient(exc: Exception) -> Transient | None:
    """A provider failure worth repeating. Unusable output is not one."""
    kind, status = _safe_failure(exc)
    if kind == "APITimeoutError":
        return Transient("TIMEOUT", limit=1)
    if kind == "APIConnectionError":
        return Transient("NETWORK")
    if status not in RETRYABLE_STATUSES or getattr(exc, "code", None) in ("insufficient_quota", "billing_hard_limit_reached"):
        return None
    headers = getattr(getattr(exc, "response", None), "headers", None) or {}
    return Transient(f"HTTP_{status}", wait=retry_after_seconds(headers.get("retry-after")))


@cache
def get_llm_client() -> ChatOpenAI:
    """Initialize the shared client on first use.

    Returns:
        A client configured with the notebook's model and API key settings.

    Raises:
        ConfigurationError: If the required LLM settings are missing.
        ImportError: If the LangChain OpenAI integration is unavailable.
    """
    from langchain_openai import ChatOpenAI

    settings = get_llm_settings()
    return ChatOpenAI(
        model=settings.model, api_key=settings.api_key, base_url=settings.base_url,
        # ask() counts and logs its own retries, so the SDK must not add more.
        timeout=LLM_TIMEOUT_SECONDS, max_retries=0,
    )


def ask(
    schema: type[ResponseModel],
    system: str,
    user: str,
    *,
    client: ChatOpenAI | None = None,
    stage: str = "structured",
    retry_unusable_once: bool = False,
) -> ResponseModel:
    """Request one structured response using the notebook's message order.

    Args:
        schema: Pydantic model describing the expected response.
        system: Extraction or query generation instructions.
        user: Source text and task context prepared by the caller.
        client: Optional caller-owned client, defaulting to the shared client.
        stage: Name its time, tokens and retries are counted under.

    Returns:
        The parsed instance of the requested schema.

    Raises:
        ConfigurationError: If default client settings are missing.
        RuntimeError: If the provider or structured response parser fails.
    """
    from langchain_core.callbacks import UsageMetadataCallbackHandler

    retry_kind = "OtherError"
    retry_type: str | None = None

    def on_retry(attempt: int, failure: Transient) -> None:
        event("llm", "structured.retry", stage=stage, attempt=attempt, code=failure.code,
              failure_class=retry_kind, **({"error_type": retry_type} if retry_type else {}))
        record(stage, retries=1)

    def classify(exc: Exception) -> Transient | None:
        nonlocal retry_kind, retry_type
        retry_kind, status = _safe_failure(exc)
        retry_type = _error_type(exc) if retry_kind == "OtherError" else None
        transient = _transient(exc)
        if transient is not None:
            return transient
        kind = retry_kind
        # Only explicitly opted-in document extraction can repeat a malformed
        # or unclassified reply once. Never repeat HTTP authorization/quota
        # errors or size/content-filter errors under this policy.
        if (retry_unusable_once and status is None and kind in {
            "ValidationError", "OutputParserException", "JSONDecodeError",
            "APIResponseValidationError", "ValueError", "OtherError",
        }):
            return Transient("UNUSABLE_REPLY" if kind != "OtherError" else "UNCLASSIFIED", limit=1)
        return None

    with operation("llm", "structured", schema=schema.__name__, stage=stage) as details:
        if client is None:
            client = get_llm_client()
        structured = client.with_structured_output(schema)

        def call() -> object:
            # Counted per attempt: a reply that cannot be used is still paid for.
            usage = UsageMetadataCallbackHandler()
            start = perf_counter()
            try:
                return structured.invoke([("system", system), ("user", user)], config={"callbacks": [usage]})
            finally:
                tokens = {
                    name: sum(model.get(name, 0) for model in usage.usage_metadata.values())
                    for name in ("input_tokens", "output_tokens")
                } if usage.usage_metadata else {}
                details.update(tokens)
                record(stage, calls=1, call_ms=(perf_counter() - start) * 1000, **tokens)

        try:
            result = with_retries(call, classify, on_retry)
        except Exception as exc:
            kind, status = _safe_failure(exc)
            failure = _transient(exc)
            code = failure.code if failure else "INVALID_OUTPUT" if kind in _INVALID_OUTPUT else (
                "UNCLASSIFIED" if kind == "OtherError" and status is None else "PERMANENT"
            )
            event("llm", "structured.provider.failed", schema=schema.__name__, stage=stage,
                  failure_class=kind, http_status=status, code=code,
                  **({"error_type": _error_type(exc)} if kind == "OtherError" else {}))
            record(stage, failed=1)
            raise StructuredRequestError("Structured LLM request failed.", safe_code=code) from None
        if not isinstance(result, schema):
            event("llm", "structured.provider.failed", schema=schema.__name__, failure_class="UnexpectedResponseType")
            record(stage, failed=1)
            raise StructuredRequestError("LLM response did not match the requested schema.", safe_code="INVALID_OUTPUT")
        # Counts only: the values are submitted document text.
        details["items"] = sum(len(value) for _, value in result if isinstance(value, list))
        return result
