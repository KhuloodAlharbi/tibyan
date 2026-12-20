"""Retrieve Arabic regulatory evidence using a reusable in-memory BM25 index.

Part 3 of notebooks/01_core_retrieval.ipynb uses the same preprocessing for
eligible chunks and queries. Both now also filter Arabic stop words before
stemming. Positive matches retain citation metadata for
standalone search and subsequent reciprocal rank fusion.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import cache
from typing import TYPE_CHECKING, Any

from ...infrastructure.config import DEFAULT_SEARCH_TOP_K
from ..models import KeywordResult
from ..repository import fetch_eligible_chunks

if TYPE_CHECKING:
    from rank_bm25 import BM25Okapi


ARABIC_LETTER = re.compile(r"[\u0621-\u064A]")
IDENTIFIER = re.compile(r"\d+(?:[.\-/]\d+)+|[A-Za-z][A-Za-z0-9]*(?:[-_.][A-Za-z0-9]+)*")

# Match whole tokens only. Keep negation (including ambiguous ما), exceptions,
# conditions and obligation terms because they can change a regulatory rule.
ARABIC_STOPWORDS = frozenset({
    "في", "من", "إلى", "الى", "عن", "على", "و", "ف", "ثم",
    "هو", "هي", "هم", "هن", "هما", "أنا", "نحن", "أنت", "أنتم",
    "هذا", "هذه", "هؤلاء", "ذلك", "تلك", "أولئك",
    "الذي", "التي", "الذين", "اللاتي", "اللذين", "اللتين",
    "هل", "كيف", "أين", "ماذا",
})


def preprocess(text: str) -> list[str]:
    """Remove common Arabic stop words from a chunk or query, keeping negation.

    Args:
        text: Original Arabic or mixed-language text.

    Returns:
        Nonempty tokens with Arabic words stemmed, followed by intact
        lowercased identifiers such as 11.3.3, 2-1-3 and nist-800.
    """
    from nltk.stem.snowball import ArabicStemmer
    from pyarabic import araby

    # Protect identifiers from punctuation splitting and Arabic stemming.
    identifiers = [i.lower() for i in IDENTIFIER.findall(text)]
    rest = IDENTIFIER.sub(" ", text)
    rest = araby.strip_tatweel(araby.strip_tashkeel(rest))
    tokens = [
        t for t in araby.tokenize(rest)
        if t not in ARABIC_STOPWORDS and any(ch.isalnum() for ch in t)
    ]
    stemmer = ArabicStemmer()
    tokens = [stemmer.stem(t) if ARABIC_LETTER.search(t) else t for t in tokens]
    return [t for t in tokens if t] + identifiers


@dataclass
class KeywordIndex:
    """BM25 corpus and original chunk rows aligned by zero-based position.

    bm25 is None when the corpus contains no searchable tokens.
    """

    bm25: BM25Okapi | None
    chunks: list[dict[str, Any]]


def build_keyword_index() -> KeywordIndex:
    """Build BM25 once from the repository's current, indexable chunks.

    Returns:
        An index in document order, including the original citation fields.

    Raises:
        ConfigurationError: If database settings are invalid.
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If the eligible chunks cannot be retrieved.
    """
    from rank_bm25 import BM25Okapi

    rows = fetch_eligible_chunks()
    corpus = [preprocess(row["chunk_text"]) for row in rows]
    return KeywordIndex(BM25Okapi(corpus) if any(corpus) else None, rows)


@cache
def get_keyword_index() -> KeywordIndex:
    """Reuse a lazily built index for calls without an injected index.

    Returns:
        The process-local index built on first use.

    Raises:
        ConfigurationError: If database settings are invalid.
        DatabaseConnectionError: If the read-only connection fails.
        DatabaseQueryError: If the eligible chunks cannot be retrieved.
    """
    return build_keyword_index()


def keyword_search(
    query: str,
    top_k: int = DEFAULT_SEARCH_TOP_K,
    index: KeywordIndex | None = None,
    *,
    regulation_ids: list[str] | None = None,
) -> list[KeywordResult]:
    """Rank eligible chunks by positive BM25 score, breaking ties by chunk ID.

    Args:
        query: Search text to preprocess with the corpus tokenizer.
        top_k: Maximum number of keyword candidates.
        index: Reusable index, defaulting to the lazy process-local index.
        regulation_ids: Restrict scoring to these regulations. None includes
            all eligible regulations and an empty list matches none.

    Returns:
        Ranked keyword hits with BM25 scores and no cosine similarity.

    Raises:
        ValueError: If top_k is less than one.
        ConfigurationError: If default index configuration is invalid.
        DatabaseConnectionError: If default index connection setup fails.
        DatabaseQueryError: If default index rows cannot be retrieved.
    """
    if top_k < 1:
        raise ValueError("top_k must be at least 1")
    if regulation_ids == []:
        return []
    tokens = preprocess(query)
    if not tokens:
        return []
    if index is None:
        index = get_keyword_index()
    if index.bm25 is None:
        return []

    if regulation_ids is None:
        scored = enumerate(index.bm25.get_scores(tokens))
    else:
        # Score only permitted positions while retaining full-corpus statistics.
        allowed = set(regulation_ids)
        positions = [
            i for i, row in enumerate(index.chunks) if row["regulation_id"] in allowed
        ]
        if not positions:
            return []
        scored = zip(positions, index.bm25.get_batch_scores(tokens, positions))

    ranked = sorted(
        ((i, score) for i, score in scored if score > 0),
        key=lambda hit: (-hit[1], index.chunks[hit[0]]["chunk_id"]),
    )
    return [
        KeywordResult(rank=rank, keyword_score=float(score), **index.chunks[i])
        for rank, (i, score) in enumerate(ranked[:top_k], start=1)
    ]
