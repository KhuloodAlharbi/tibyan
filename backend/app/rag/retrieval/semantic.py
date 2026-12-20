"""Retrieve semantic candidates for standalone and hybrid regulatory search.

Part 3 of notebooks/01_core_retrieval.ipynb ranks eligible chunks by pgvector
cosine distance. The repository supplies shared filters and citation fields.
"""

from ...infrastructure.config import DEFAULT_SEARCH_TOP_K
from ...infrastructure.database import fetch_all
from ..models import SearchResult
from ..repository import ELIGIBLE_SQL, REGULATION_FILTER_SQL, RESULT_COLUMNS, to_results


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

    # Bind pgvector's text representation separately from the SQL.
    vector_text = "[" + ",".join(map(str, query_embedding)) + "]"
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
            "q": vector_text,
            "k": top_k,
            "min": min_similarity,
            "regulation_ids": regulation_ids,
        },
    )
    return to_results(rows)
