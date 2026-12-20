"""Retrieve independent evidence lists for generated compliance queries.

Part 7 of notebooks/01_core_retrieval.ipynb runs hybrid retrieval and
reranking sequentially, retaining each query's timing and failure status.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
from typing import TYPE_CHECKING

from ...infrastructure.events import event
from ..models import QueryRetrieval
from ..understanding.models import SearchQuery
from .hybrid import hybrid_search
from .keyword import KeywordIndex
from .reranker import rerank

if TYPE_CHECKING:
    import requests


def multi_query_retrieve(
    queries: dict[str, SearchQuery],
    semantic_k: int,
    keyword_k: int,
    top_k: int,
    *,
    regulation_ids: list[str] | None = None,
    index: KeywordIndex | None = None,
    session: requests.Session | None = None,
    keyword_pool: ThreadPoolExecutor | None = None,
) -> list[QueryRetrieval]:
    """Run hybrid search and reranking separately for every supplied query.

    Args:
        queries: Queries keyed by their previously assigned IDs.
        semantic_k: Semantic candidate limit per query.
        keyword_k: BM25 candidate limit per query.
        top_k: Final evidence limit per query.
        regulation_ids: Optional restriction shared by both search methods.
        index: Reusable BM25 index.
        session: Caller-owned Databricks HTTP session.
        keyword_pool: Worker-owned pool for the BM25 branch of each query.

    Returns:
        One timed outcome per input in insertion order. A retrieval failure
        records a safe error for that query and processing continues.
    """
    retrievals: list[QueryRetrieval] = []
    for query_id, query in queries.items():
        start = perf_counter()
        event("rag", "compliance.query", query_id=query_id, origins=len(query.origins))
        stage = "Hybrid search"
        try:
            candidates = hybrid_search(
                query.query,
                semantic_k=semantic_k,
                keyword_k=keyword_k,
                regulation_ids=regulation_ids,
                index=index,
                session=session,
                keyword_pool=keyword_pool,
            )
            stage = "Reranking"
            results = rerank(
                query.query, candidates, top_k=top_k, session=session
            )
            error = None
        except Exception as exc:
            # Raw provider diagnostics may contain query text or credentials.
            event("rag", "compliance.failed", query_id=query_id, stage=stage, error=type(exc).__name__)
            results = []
            error = f"{stage} failed ({type(exc).__name__})"
        retrievals.append(
            QueryRetrieval(query_id, query, results, perf_counter() - start, error)
        )
    return retrievals
