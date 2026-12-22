"""Read eligible regulatory evidence from rag.regulation_chunks.

Parts 3 and 6 of notebooks/01_core_retrieval.ipynb share result columns,
eligibility rules and document order for BM25 and requirement extraction.
The infrastructure layer handles connections and transaction cleanup.
"""

from typing import Any

from ..infrastructure.database import fetch_all
from .models import SearchResult


# Only fixed SQL fragments are interpolated. Caller values are bound separately.
RESULT_COLUMNS = """chunk_id, regulation_id, regulation_title_ar, article_label, article_number,
    page_start, page_end, official_source_url, version_status, chunk_text, metadata"""
ELIGIBLE_SQL = "version_status = 'current' AND metadata ->> 'indexable' = 'true'"
REGULATION_FILTER_SQL = """(
    %(regulation_ids)s::text[] IS NULL OR regulation_id = ANY(%(regulation_ids)s::text[])
)"""
DOCUMENT_ORDER_SQL = """metadata ->> 'document_id',
    (metadata ->> 'chunk_index')::int, chunk_id"""


def to_results(rows: list[dict[str, Any]]) -> list[SearchResult]:
    """Assign one-based ranks without modifying the input rows.

    Args:
        rows: Ordered result columns with an optional similarity_score.

    Returns:
        Ranked chunks in the original database order.

    Raises:
        TypeError: If a row does not match the SearchResult fields.
    """
    return [SearchResult(rank=rank, **row) for rank, row in enumerate(rows, start=1)]


def fetch_eligible_chunks(
    regulation_ids: list[str] | None = None,
) -> list[dict[str, Any]]:
    """Fetch ordered chunk rows for BM25 construction or regulation lookup.

    Args:
        regulation_ids: Restrict results to these IDs. None includes all
            eligible regulations and an empty list matches none.

    Returns:
        Rows in document and numeric chunk order, with chunk_id breaking ties.

    Raises:
        ConfigurationError: If database settings are invalid.
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If PostgreSQL cannot complete the read.
    """
    return fetch_all(
        f"""
        SELECT {RESULT_COLUMNS}
        FROM rag.regulation_chunks
        WHERE {ELIGIBLE_SQL} AND {REGULATION_FILTER_SQL}
        ORDER BY {DOCUMENT_ORDER_SQL}
        """,
        {"regulation_ids": regulation_ids},
    )


def fetch_regulation_chunks(regulation_id: str) -> list[SearchResult]:
    """Load a single regulation for requirement extraction.

    Args:
        regulation_id: Exact identifier of the requested regulation.

    Returns:
        Eligible chunks ranked by document order, or an empty list.

    Raises:
        ConfigurationError: If database settings are invalid.
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If PostgreSQL cannot complete the read.
    """
    return to_results(fetch_eligible_chunks([regulation_id]))


def fetch_chunks(chunk_ids: list[str]) -> list[SearchResult]:
    """Read eligible passages by ID. A withdrawn passage is left out.

    Raises:
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If PostgreSQL cannot complete the read.
    """
    return to_results(fetch_all(
        f"""
        SELECT {RESULT_COLUMNS}
        FROM rag.regulation_chunks
        WHERE chunk_id = ANY(%(ids)s::text[]) AND {ELIGIBLE_SQL}
        ORDER BY chunk_id
        """,
        {"ids": chunk_ids},
    ))
