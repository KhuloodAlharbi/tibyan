"""Generate query vectors for semantic retrieval using Databricks serving.

Part 3 of notebooks/01_core_retrieval.ipynb supplies the query instruction,
request format and L2 normalization. Databricks owns document embeddings.
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING

from ..infrastructure.config import EMBEDDING_TIMEOUT_SECONDS, get_embedding_settings

if TYPE_CHECKING:
    import requests


EMBEDDING_QUERY_INSTRUCTION = (
    "Instruct: Given a question about Saudi financial and data-protection regulations, "
    "retrieve the regulation passages that answer it\nQuery: "
)


def embed_query(query: str, *, session: requests.Session | None = None) -> list[float]:
    """Embed one query using the configured Databricks serving endpoint.

    Args:
        query: Original question or generated regulatory search text.
        session: Optional reusable HTTP session owned and closed by the caller.

    Returns:
        A unit-length vector with the configured number of dimensions.

    Raises:
        ConfigurationError: If embedding settings are missing or invalid.
        RuntimeError: If the endpoint is unreachable or returns an HTTP error.
        ValueError: If the response is malformed or the vector is invalid.
    """
    import requests

    settings = get_embedding_settings()
    post = session.post if session is not None else requests.post
    try:
        response = post(
            f"https://{settings.host}/serving-endpoints/{settings.endpoint}/invocations",
            headers={"Authorization": f"Bearer {settings.token}"},
            json={"input": [EMBEDDING_QUERY_INSTRUCTION + query]},
            timeout=EMBEDDING_TIMEOUT_SECONDS,
        )
    except requests.RequestException:
        raise RuntimeError("Embedding endpoint could not be reached") from None
    if not response.ok:
        raise RuntimeError(f"Embedding endpoint returned HTTP {response.status_code}")

    try:
        vector = response.json()["data"][0]["embedding"]
    except (ValueError, KeyError, IndexError, TypeError):
        raise ValueError("Invalid embedding response structure") from None
    if not isinstance(vector, list):
        raise ValueError("Expected an embedding array")
    if len(vector) != settings.dimensions:
        raise ValueError(f"Expected {settings.dimensions} dimensions, got {len(vector)}")
    # JSON booleans must not be interpreted as integer coordinates.
    if any(type(x) not in (int, float) for x in vector):
        raise ValueError("Embedding contains non-numeric values")
    try:
        if not all(math.isfinite(x) for x in vector):
            raise ValueError("Embedding contains NaN or Infinity")
        norm = math.sqrt(sum(x * x for x in vector))
    except OverflowError:
        raise ValueError("Embedding exceeds numeric limits") from None
    if not math.isfinite(norm) or norm == 0:
        raise ValueError("Embedding must have a finite, nonzero norm")
    return [x / norm for x in vector]
