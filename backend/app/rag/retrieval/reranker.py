"""Rerank fused regulatory evidence with the Qwen3 cross-encoder.

Part 5 of notebooks/01_core_retrieval.ipynb scores query-passage pairs and
selects the final Top-K while preserving fusion ranks and citation metadata.
"""

from __future__ import annotations

import logging
from dataclasses import fields
from time import perf_counter
from typing import TYPE_CHECKING

from ...infrastructure.config import RERANKER_TIMEOUT_SECONDS, get_reranker_settings
from ...infrastructure.databricks import invoke_endpoint
from ...infrastructure.events import event
from ..models import HybridResult, RerankedResult

if TYPE_CHECKING:
    import requests


logger = logging.getLogger("uvicorn.error.tibyan")


def _predict(
    query: str, candidates: list[HybridResult], session: requests.Session | None,
) -> list[float]:
    """Return one hosted Qwen3 probability per candidate in submission order."""
    records = [{"query": query, "passage": hit.chunk_text} for hit in candidates]
    try:
        response = invoke_endpoint(
            get_reranker_settings(),
            {"dataframe_records": records},
            session=session,
            timeout=RERANKER_TIMEOUT_SECONDS,
            operation="Reranker",
        )
    except ValueError:
        raise RuntimeError("Invalid reranker response") from None

    scores = response.get("predictions")
    if not isinstance(scores, list) or len(scores) != len(records):
        raise RuntimeError("Expected one reranker prediction per candidate")
    # The endpoint returns probabilities. Reject booleans, NaN and infinities.
    if any(type(score) not in (int, float) or not 0 <= score <= 1 for score in scores):
        raise RuntimeError("Invalid reranker probability")
    return [float(score) for score in scores]


def rerank(
    query: str,
    candidates: list[HybridResult],
    top_k: int,
    min_score: float | None = None,
    *,
    session: requests.Session | None = None,
) -> list[RerankedResult]:
    """Score fused candidates and assign final ranks to the selected evidence.

    Args:
        query: Original question or generated regulatory query.
        candidates: Unique hybrid hits for this query in fusion order.
        top_k: Maximum number of results after score filtering.
        min_score: Inclusive reranker threshold, or None to keep all scores.
        session: Caller-owned Databricks HTTP session.

    Returns:
        Results ordered by descending reranker score, then by chunk ID.

    Raises:
        ValueError: If top_k is invalid.
        ConfigurationError: If serving settings are invalid.
        RuntimeError: If inference fails or returns invalid predictions.
    """
    if top_k < 1:
        raise ValueError("top_k must be at least 1")
    if not candidates:
        event("rag", "rerank.skipped", reason="no_candidates")
        logger.info("[retrieval] reranking skipped (no candidates)")
        return []

    start = perf_counter()
    event("rag", "rerank.start", candidates=len(candidates), top_k=top_k, min_score=min_score)
    try:
        scores = _predict(query, candidates, session)
    except Exception as exc:
        event("rag", "rerank.failed", error=type(exc).__name__)
        raise
    scored = list(zip(candidates, scores, strict=True))
    scored.sort(key=lambda pair: (-pair[1], pair[0].chunk_id))
    if min_score is not None:
        scored = [pair for pair in scored if pair[1] >= min_score]

    # Copy only selected hits. Keep the original RRF rank separate from final_rank.
    hybrid_fields = fields(HybridResult)
    results = [
        RerankedResult(
            **{field.name: getattr(candidate, field.name) for field in hybrid_fields},
            reranker_score=score,
            final_rank=position,
        )
        for position, (candidate, score) in enumerate(scored[:top_k], start=1)
    ]
    event(
        "rag", "rerank.done", ms=round((perf_counter() - start) * 1000, 1),
        hits=[{"chunk_id": hit.chunk_id, "final_rank": hit.final_rank,
               "reranker_score": hit.reranker_score} for hit in results],
    )
    logger.info(
        "[retrieval] reranking=%.1fms candidates=%d returned=%d",
        (perf_counter() - start) * 1000, len(candidates), len(results),
    )
    return results
