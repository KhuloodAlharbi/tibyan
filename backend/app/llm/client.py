"""Provide structured LLM calls for extraction and query construction.

Part 6 of notebooks/01_core_retrieval.ipynb uses a shared ChatOpenAI client
and a response schema selected by the calling understanding function.
"""

from __future__ import annotations

from functools import cache
from typing import TYPE_CHECKING, TypeVar

from pydantic import BaseModel

from ..infrastructure.events import operation
from ..infrastructure.config import get_llm_settings

if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


ResponseModel = TypeVar("ResponseModel", bound=BaseModel)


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
        model=settings.model, api_key=settings.api_key, base_url=settings.base_url
    )


def ask(
    schema: type[ResponseModel],
    system: str,
    user: str,
    *,
    client: ChatOpenAI | None = None,
) -> ResponseModel:
    """Request one structured response using the notebook's message order.

    Args:
        schema: Pydantic model describing the expected response.
        system: Extraction or query generation instructions.
        user: Source text and task context prepared by the caller.
        client: Optional caller-owned client, defaulting to the shared client.

    Returns:
        The parsed instance of the requested schema.

    Raises:
        ConfigurationError: If default client settings are missing.
        RuntimeError: If the provider or structured response parser fails.
    """
    with operation("llm", "structured", schema=schema.__name__) as details:
        if client is None:
            client = get_llm_client()
        try:
            result = client.with_structured_output(schema).invoke(
                [("system", system), ("user", user)]
            )
        except Exception:
            raise RuntimeError("Structured LLM request failed.") from None
        if not isinstance(result, schema):
            raise RuntimeError("LLM response did not match the requested schema.")
        details["output"] = result.model_dump(mode="json")
        return result
