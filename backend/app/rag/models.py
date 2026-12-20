"""Carry regulatory evidence through retrieval, fusion and reranking.

Based on Parts 3–5 and 7 of notebooks/01_core_retrieval.ipynb. All stages retain
the original chunk and its citation metadata for downstream PDF highlighting.
"""

from dataclasses import dataclass, field
from typing import Any

from .understanding.models import Clause, RegulatoryRequirement, SearchQuery


@dataclass
class SearchResult:
    """One regulatory chunk with its one-based rank and optional cosine score.

    Metadata retains document identity, chunk order, source files and PDF block
    references. Direct lookups and keyword-only hits can omit similarity_score.
    """

    rank: int
    chunk_id: str
    regulation_id: str
    regulation_title_ar: str | None
    article_label: str | None
    article_number: str | None
    page_start: int | None
    page_end: int | None
    official_source_url: str | None
    version_status: str | None
    chunk_text: str
    metadata: dict[str, Any] | None
    similarity_score: float | None = field(default=None, kw_only=True)


@dataclass
class KeywordResult(SearchResult):
    """An Arabic keyword hit with its BM25 rank and lexical relevance score."""

    keyword_score: float | None = None


@dataclass
class HybridResult(SearchResult):
    """A fused candidate whose rank is its position after reciprocal rank fusion.

    Each contributing list retains its own rank and score. A missing rank
    means the candidate did not appear in that list.
    """

    semantic_rank: int | None = None
    keyword_rank: int | None = None
    keyword_score: float | None = None
    rrf_score: float = 0.0


@dataclass
class RerankedResult(HybridResult):
    """Evidence scored by the cross-encoder for final Top-K selection.

    final_rank records the reranker position while rank retains the fused
    position for comparison. Both refer to the same query.
    """

    reranker_score: float | None = None
    final_rank: int | None = None


@dataclass
class QueryRetrieval:
    """One query's ID, source links, ranked evidence and elapsed seconds.

    A failed query retains its error and an empty results list so callers
    can distinguish failure from a successful search with no matches.
    """

    query_id: str
    query: SearchQuery
    results: list[RerankedResult]
    seconds: float
    error: str | None = None


@dataclass
class DocumentRetrieval:
    """One submission's clauses, applicable requirements, evidence and issues.

    Each query view lists only local origins. Ranked result lists are shared
    across documents and should be treated as read-only.
    """

    document_id: str
    document_type: str
    clauses: list[Clause]
    requirement_ids: list[str]
    retrievals: list[QueryRetrieval]
    issues: list[str]


@dataclass
class ComplianceRetrieval:
    """A regulation's shared requirements and issues plus per-document evidence."""

    regulation_id: str
    requirements: list[RegulatoryRequirement]
    documents: list[DocumentRetrieval]
    issues: list[str]
