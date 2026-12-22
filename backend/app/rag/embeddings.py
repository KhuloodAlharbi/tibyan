"""Generate query vectors for semantic retrieval using Databricks serving.

Part 3 of notebooks/01_core_retrieval.ipynb supplies the query instruction,
request format and L2 normalization. Databricks owns document embeddings.
"""

from __future__ import annotations

import math
from array import array
from typing import TYPE_CHECKING

from ..infrastructure.config import EMBEDDING_TIMEOUT_SECONDS, get_embedding_settings
from ..infrastructure.cache import RecentCache, digest
from ..infrastructure.databricks import invoke_endpoint
from ..infrastructure.errors import EndpointError
from ..infrastructure.metrics import record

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
    settings = get_embedding_settings()
    response = invoke_endpoint(
        settings, {"input": [EMBEDDING_QUERY_INSTRUCTION + query]},
        session=session, timeout=EMBEDDING_TIMEOUT_SECONDS, operation="Embedding",
    )
    try:
        vector = response["data"][0]["embedding"]
    except (ValueError, KeyError, IndexError, TypeError):
        raise ValueError("Invalid embedding response structure") from None
    return _normalized(vector, settings.dimensions)


def _normalized(vector: object, dimensions: int) -> list[float]:
    """Check one returned vector and scale it to unit length."""
    if not isinstance(vector, list):
        raise ValueError("Expected an embedding array")
    if len(vector) != dimensions:
        raise ValueError(f"Expected {dimensions} dimensions, got {len(vector)}")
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


# About 8 KB each. Keyed by a hash, so no query text is kept.
_vectors: RecentCache[array] = RecentCache(2000)


def embed_queries(
    queries: list[str], *, session: requests.Session | None = None,
) -> list[list[float] | Exception]:
    """Embed several queries in one request, reusing earlier vectors.

    A request the endpoint refuses, or a malformed answer, is split in halves
    until the queries responsible are found. Lost connections and throttling
    were already retried, so they are not multiplied by splitting.

    Args:
        queries: Generated search texts.
        session: HTTP session used by the calling thread only.

    Returns:
        One vector or failure per query, in the same order.

    Raises:
        ConfigurationError: If embedding settings are missing or invalid.
    """
    settings = get_embedding_settings()
    keys = [
        digest(settings.host, settings.endpoint, str(settings.dimensions), EMBEDDING_QUERY_INSTRUCTION, query)
        for query in queries
    ]
    found: dict[str, list[float] | Exception] = {}
    missing: dict[str, str] = {}
    for key, query in zip(keys, queries, strict=True):
        cached = _vectors.get(key)
        if cached is not None:
            found[key] = list(cached)
        else:
            missing[key] = query

    def embed(items: list[tuple[str, str]]) -> None:
        record("embedding", calls=1)
        try:
            response = invoke_endpoint(
                settings, {"input": [EMBEDDING_QUERY_INSTRUCTION + query for _, query in items]},
                session=session, timeout=EMBEDDING_TIMEOUT_SECONDS, operation="Embedding",
            )
            vectors = _in_request_order(response, len(items))
        except (EndpointError, ValueError) as exc:
            refused = isinstance(exc, ValueError) or exc.safe_code in ("HTTP_400", "HTTP_413", "HTTP_422")
            if refused and len(items) > 1:
                half = len(items) // 2
                embed(items[:half])
                embed(items[half:])
            else:
                found.update((key, exc) for key, _ in items)
            return
        for (key, _), vector in zip(items, vectors, strict=True):
            try:
                normalized = _normalized(vector, settings.dimensions)
            except ValueError as exc:
                found[key] = exc
            else:
                found[key] = normalized
                _vectors.put(key, array("d", normalized))

    if missing:
        embed(list(missing.items()))
    record("embedding", queries=len(queries), reused=len(set(keys)) - len(missing))
    return [found[key] for key in keys]


def _in_request_order(response: dict[str, object], count: int) -> list[object]:
    """Return the vectors in input order, using the indexes when given."""
    try:
        data = response["data"]
        positions = [item.get("index", i) for i, item in enumerate(data)]
        if sorted(positions) != list(range(count)):
            raise ValueError
        return [item["embedding"] for _, item in sorted(zip(positions, data), key=lambda pair: pair[0])]
    except (KeyError, TypeError, AttributeError, ValueError):
        raise ValueError("Invalid embedding response structure") from None
