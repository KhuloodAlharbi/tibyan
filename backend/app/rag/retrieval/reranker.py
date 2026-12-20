"""Rerank fused regulatory evidence with the Qwen3 cross-encoder.

Part 5 of notebooks/01_core_retrieval.ipynb scores query-passage pairs and
selects the final Top-K while preserving fusion ranks and citation metadata.
"""

from __future__ import annotations

import logging
from dataclasses import fields
from functools import cache
from time import perf_counter
from typing import TYPE_CHECKING

from ...infrastructure.config import (
    DEFAULT_RERANKER_BATCH_SIZE,
    DEFAULT_RERANKER_DEVICE,
    RERANKER_MODEL,
)
from ..models import HybridResult, RerankedResult

if TYPE_CHECKING:
    import torch
    from sentence_transformers import CrossEncoder


logger = logging.getLogger("uvicorn.error.tibyan")

RERANK_INSTRUCTION = (
    "Given a regulatory question or requirement, judge whether the regulation passage "
    "contains the evidence needed to answer or verify it."
)


@cache
def load_reranker(
    device: str = DEFAULT_RERANKER_DEVICE,
    dtype: torch.dtype | None = None,
) -> CrossEncoder:
    """Load Qwen3 on demand and reuse it for subsequent identical calls.

    Args:
        device: PyTorch inference device, defaulting to CPU.
        dtype: Model precision, defaulting to torch.float32 on first use.

    Returns:
        A process-local cross-encoder ready to score query-passage pairs.

    Raises:
        ImportError: If a model dependency is unavailable.
        OSError: If model files cannot be loaded.
        RuntimeError: If the requested device cannot initialize the model.
    """
    import torch
    from sentence_transformers import CrossEncoder

    if dtype is None:
        dtype = torch.float32
    return CrossEncoder(RERANKER_MODEL, device=device, model_kwargs={"dtype": dtype})


def rerank(
    query: str,
    candidates: list[HybridResult],
    top_k: int,
    min_score: float | None = None,
    batch_size: int = DEFAULT_RERANKER_BATCH_SIZE,
    model: CrossEncoder | None = None,
) -> list[RerankedResult]:
    """Score fused candidates and assign final ranks to the selected evidence.

    Args:
        query: Original question or generated regulatory query.
        candidates: Unique hybrid hits for this query in fusion order.
        top_k: Maximum number of results after score filtering.
        min_score: Inclusive reranker threshold, or None to keep all scores.
        batch_size: Number of query-passage pairs per inference batch.
        model: Reusable cross-encoder, defaulting to the cached Qwen3 model.

    Returns:
        Results ordered by descending reranker score, then by chunk ID.
        Empty input returns immediately without loading model dependencies.

    Raises:
        ValueError: If a limit is invalid or the score count differs from the
            candidate count.
        ImportError: If a required inference dependency is unavailable.
        OSError: If the default model files cannot be loaded.
        RuntimeError: If model initialization or inference fails.
    """
    if top_k < 1:
        raise ValueError("top_k must be at least 1")
    if batch_size < 1:
        raise ValueError("batch_size must be at least 1")
    if not candidates:
        logger.info("[retrieval] reranking skipped (no candidates)")
        return []

    start = perf_counter()
    import torch

    if model is None:
        model = load_reranker()

    # The Qwen cross-encoder template supplies the prompt structure. Apply
    # sigmoid to the yes/no logit difference as in the notebook.
    scores = model.predict(
        [(query, candidate.chunk_text) for candidate in candidates],
        prompt=RERANK_INSTRUCTION,
        batch_size=batch_size,
        activation_fn=torch.nn.Sigmoid(),
    )
    scored = [
        (candidate, float(score))
        for candidate, score in zip(candidates, scores, strict=True)
    ]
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
    logger.info(
        "[retrieval] reranking=%.1fms candidates=%d returned=%d",
        (perf_counter() - start) * 1000, len(candidates), len(results),
    )
    return results
