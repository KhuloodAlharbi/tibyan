"""Retrieve semantic candidates for standalone and hybrid regulatory search.

Part 3 of notebooks/01_core_retrieval.ipynb ranks eligible chunks by pgvector
cosine distance. The repository supplies shared filters and citation fields.
"""

from ...infrastructure.config import DEFAULT_SEARCH_TOP_K
from ...infrastructure.database import fetch_all
from ..models import SearchResult
from ..repository import ELIGIBLE_SQL, REGULATION_FILTER_SQL, RESULT_COLUMNS, to_results


def _as_text(vector: list[float]) -> str:
    """pgvector's text representation, bound separately from the SQL."""
    return "[" + ",".join(map(str, vector)) + "]"


def semantic_matches(
    vectors: list[list[float]], top_k: int, *, regulation_ids: list[str] | None = None,
) -> list[list[tuple[str, float]]]:
    """Run several exact searches in one round trip.

    Each vector is ranked on its own, with the same filters, order and limit as
    semantic_search(). Only IDs and scores return, since queries share passages.

    Args:
        vectors: Validated query vectors.
        top_k: Maximum number of candidates per vector.
        regulation_ids: Restrict candidates to these regulations before ranking.

    Returns:
        One list of (chunk ID, cosine similarity) per vector, best first.

    Raises:
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If PostgreSQL cannot execute the search.
    """
    # MATERIALIZED parses each vector once instead of once per passage.
    rows = fetch_all(
        f"""
        WITH q AS MATERIALIZED (
            SELECT position, vector_text::vector AS query_vector
            FROM unnest(%(vectors)s::text[]) WITH ORDINALITY AS u(vector_text, position)
        )
        SELECT q.position, hit.chunk_id, hit.similarity_score
        FROM q CROSS JOIN LATERAL (
            SELECT chunk_id, embedding <=> q.query_vector AS distance,
                   1 - (embedding <=> q.query_vector) AS similarity_score
            FROM rag.regulation_chunks
            WHERE {ELIGIBLE_SQL} AND {REGULATION_FILTER_SQL}
            ORDER BY embedding <=> q.query_vector, chunk_id
            LIMIT %(k)s
        ) hit
        ORDER BY q.position, hit.distance, hit.chunk_id
        """,
        {"vectors": [_as_text(vector) for vector in vectors], "k": top_k, "regulation_ids": regulation_ids},
    )
    matches: list[list[tuple[str, float]]] = [[] for _ in vectors]
    for row in rows:
        matches[row["position"] - 1].append((row["chunk_id"], row["similarity_score"]))
    return matches


def semantic_search(
    query_embedding: list[float],
    top_k: int = DEFAULT_SEARCH_TOP_K,
    min_similarity: float | None = None,
    *,
    regulation_ids: list[str] | None = None,
) -> list[SearchResult]:
    """Find eligible chunks by exact cosine similarity to a query vector.

    Args:
        query_embedding: Validated query vector from embed_query().
        top_k: Maximum number of semantic candidates to return.
        min_similarity: Inclusive cosine similarity threshold, or None to skip it.
        regulation_ids: Restrict candidates to these regulations before ranking.
            None includes all eligible regulations and an empty list matches none.

    Returns:
        Ranked chunks with cosine scores, highest first, breaking ties by chunk ID.

    Raises:
        ValueError: If top_k is less than one.
        ConfigurationError: If database settings are invalid.
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If PostgreSQL cannot execute the vector search.
    """
    if top_k < 1:
        raise ValueError("top_k must be at least 1")

    rows = fetch_all(
        f"""
        SELECT {RESULT_COLUMNS},
               1 - (embedding <=> %(q)s::vector) AS similarity_score
        FROM rag.regulation_chunks
        WHERE {ELIGIBLE_SQL}
          AND {REGULATION_FILTER_SQL}
          AND (%(min)s::float8 IS NULL OR 1 - (embedding <=> %(q)s::vector) >= %(min)s)
        ORDER BY embedding <=> %(q)s::vector, chunk_id
        LIMIT %(k)s
        """,
        {
            "q": _as_text(query_embedding),
            "k": top_k,
            "min": min_similarity,
            "regulation_ids": regulation_ids,
        },
    )
    return to_results(rows)
