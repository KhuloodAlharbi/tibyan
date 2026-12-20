"""Retrieve a known regulatory article directly in document order.

Part 3 of notebooks/01_core_retrieval.ipynb uses exact identifiers and the
repository's shared eligibility and citation fields without embedding or scoring.
"""

from ...infrastructure.database import fetch_all
from ..models import SearchResult
from ..repository import DOCUMENT_ORDER_SQL, ELIGIBLE_SQL, RESULT_COLUMNS, to_results


def article_lookup(regulation_id: str, article_number: str) -> list[SearchResult]:
    """Fetch every eligible chunk of one article within a regulation.

    Args:
        regulation_id: Exact regulation identifier.
        article_number: Article number as stored in the regulation chunks.

    Returns:
        Chunks ordered by document, numeric chunk index and chunk ID, with
        similarity_score set to None. An unmatched article returns an empty list.

    Raises:
        ConfigurationError: If database settings are invalid.
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If PostgreSQL cannot complete the lookup.
    """
    rows = fetch_all(
        f"""
        SELECT {RESULT_COLUMNS}
        FROM rag.regulation_chunks
        WHERE {ELIGIBLE_SQL}
          AND regulation_id = %(regulation_id)s
          AND article_number = %(article_number)s
        ORDER BY {DOCUMENT_ORDER_SQL}
        """,
        {"regulation_id": regulation_id, "article_number": article_number},
    )
    return to_results(rows)
