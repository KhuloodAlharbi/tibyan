"""Fuse semantic and Arabic BM25 candidates for one regulatory query.

Part 4 of notebooks/01_core_retrieval.ipynb combines ranks using Reciprocal
Rank Fusion (RRF) and retains every unique chunk in fusion order.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from dataclasses import fields
from time import perf_counter
from typing import TYPE_CHECKING

from ...infrastructure.config import DEFAULT_RRF_K
from ...infrastructure.events import event
from ...infrastructure.metrics import record
from ..embeddings import embed_query
from ..models import HybridResult, KeywordResult, SearchResult
from .keyword import KeywordIndex, keyword_search
from .semantic import semantic_search

if TYPE_CHECKING:
    import requests


logger = logging.getLogger("uvicorn.error.tibyan")


def fuse(
    semantic: list[SearchResult], keyword: list[KeywordResult], rrf_k: int = DEFAULT_RRF_K,
) -> list[HybridResult]:
    """Merge one query's two rankings by reciprocal rank fusion.

    Returns:
        Unique chunks in descending fusion score order, chunk ID breaking ties.
    """
    # Copy the first hit's citation fields. Semantic hits come first so a
    # keyword match cannot overwrite an existing cosine score with None.
    base_fields = fields(SearchResult)
    candidates: dict[str, HybridResult] = {}
    for hit in semantic + keyword:
        if hit.chunk_id not in candidates:
            candidates[hit.chunk_id] = HybridResult(
                **{field.name: getattr(hit, field.name) for field in base_fields}
            )

    # Each list contributes only for chunks it retrieved.
    for hit in semantic:
        candidate = candidates[hit.chunk_id]
        candidate.semantic_rank = hit.rank
        candidate.rrf_score += 1 / (rrf_k + hit.rank)
    for hit in keyword:
        candidate = candidates[hit.chunk_id]
        candidate.keyword_rank = hit.rank
        candidate.keyword_score = hit.keyword_score
        candidate.rrf_score += 1 / (rrf_k + hit.rank)

    ranked = sorted(candidates.values(), key=lambda c: (-c.rrf_score, c.chunk_id))
    for rank, candidate in enumerate(ranked, start=1):
        candidate.rank = rank
    return ranked


def hybrid_search(
    query: str,
    semantic_k: int,
    keyword_k: int,
    rrf_k: int = DEFAULT_RRF_K,
    *,
    regulation_ids: list[str] | None = None,
    index: KeywordIndex | None = None,
    session: requests.Session | None = None,
    keyword_pool: ThreadPoolExecutor | None = None,
) -> list[HybridResult]:
    """Combine two independently limited rankings for the same query.

    Args:
        query: Original text for embedding and keyword preprocessing.
        semantic_k: Maximum number of cosine similarity candidates.
        keyword_k: Maximum number of positive BM25 candidates.
        rrf_k: Nonnegative offset added to each one-based rank.
        regulation_ids: Restrict both searches to these IDs. None allows all
            eligible regulations and an empty list matches none.
        index: Optional reusable BM25 index.
        session: Optional caller-owned HTTP session for query embeddings.
        keyword_pool: Shared BM25 executor. Standalone calls own a temporary worker.

    Returns:
        Unique chunks in descending fusion score order, with original ranks,
        scores and citation metadata. Chunk ID breaks ties.

    Raises:
        ValueError: If limits, the offset or the embedding are invalid.
        RuntimeError: If the embedding endpoint fails.
        ConfigurationError: If required settings are invalid.
        DatabaseConnectionError: If a database connection fails.
        DatabaseQueryError: If a retrieval query fails.
    """
    if semantic_k < 1 or keyword_k < 1:
        raise ValueError("semantic_k and keyword_k must be at least 1")
    if rrf_k < 0:
        raise ValueError("rrf_k must be nonnegative")
    event("rag", "search.start", semantic_k=semantic_k, keyword_k=keyword_k,
          filters=len(regulation_ids or []))
    if regulation_ids == []:
        event("rag", "search.skipped", reason="empty_filter")
        return []

    def timed_keyword_search() -> tuple[list[KeywordResult], float]:
        """Measure BM25 work independently of pool queue time.

        Returns:
            Keyword candidates and elapsed milliseconds in the worker.
        """
        started = perf_counter()
        hits = keyword_search(query, top_k=keyword_k, index=index, regulation_ids=regulation_ids)
        return hits, (perf_counter() - started) * 1000

    start = perf_counter()
    # Run BM25 in the pool while this thread waits for Databricks and PostgreSQL.
    scope = nullcontext(keyword_pool) if keyword_pool is not None else ThreadPoolExecutor(max_workers=1)
    with scope as pool:
        pending = pool.submit(timed_keyword_search)
        try:
            embedding_start = perf_counter()
            vector = embed_query(query, session=session)
            semantic_start = perf_counter()
            semantic = semantic_search(vector, top_k=semantic_k, regulation_ids=regulation_ids)
            semantic_end = perf_counter()
        except Exception:
            pending.cancel()
            raise
        keyword, keyword_ms = pending.result()

    fusion_start = perf_counter()
    ranked = fuse(semantic, keyword, rrf_k)
    end = perf_counter()
    event(
        "rag", "search.done", semantic_hits=len(semantic), bm25_hits=len(keyword),
        candidates=len(ranked), embedding_ms=round((semantic_start - embedding_start) * 1000, 1),
        semantic_ms=round((semantic_end - semantic_start) * 1000, 1),
        bm25_ms=round(keyword_ms, 1), fusion_ms=round((end - fusion_start) * 1000, 1),
        total_ms=round((end - start) * 1000, 1),
    )
    record("embedding", calls=1, call_ms=(semantic_start - embedding_start) * 1000)
    record("semantic_search", calls=1, call_ms=(semantic_end - semantic_start) * 1000)
    record("keyword_search", calls=1, call_ms=keyword_ms)
    logger.info(
        "[retrieval] embedding=%.1fms semantic=%.1fms bm25=%.1fms "
        "parallel_wall=%.1fms rrf=%.1fms hybrid_total=%.1fms candidates=%d",
        (semantic_start - embedding_start) * 1000,
        (semantic_end - semantic_start) * 1000,
        keyword_ms,
        (fusion_start - start) * 1000,
        (end - fusion_start) * 1000,
        (end - start) * 1000,
        len(ranked),
    )
    return ranked
