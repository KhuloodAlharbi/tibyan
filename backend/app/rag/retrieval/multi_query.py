"""Retrieve independent evidence lists for generated compliance queries.

Queries are embedded and searched in small batches, a few at a time. Each query
keeps its own ranking, exactly as if it had been searched alone, and its own
failure status.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field, replace
from queue import SimpleQueue
from time import perf_counter
from typing import TYPE_CHECKING

from ...infrastructure.config import get_search_limits
from ...infrastructure.errors import DatabaseQueryError
from ...infrastructure.events import event
from ...infrastructure.metrics import progress, record
from ...infrastructure.parallel import map_in_order
from ..embeddings import embed_queries
from ..models import HybridResult, KeywordResult, QueryRetrieval, SearchResult
from ..repository import fetch_chunks
from ..understanding.models import SearchQuery
from .hybrid import fuse
from .keyword import KeywordIndex, keyword_search
from .semantic import semantic_matches

if TYPE_CHECKING:
    import requests


@dataclass
class _Search:
    """One query's progress through the batch stages."""

    query_id: str
    query: SearchQuery
    matches: list[tuple[str, float]] = field(default_factory=list)
    keyword: list[KeywordResult] = field(default_factory=list)
    seconds: float = 0.0
    error: Exception | None = None


def _batches(items: list, size: int) -> list[list]:
    return [items[i:i + size] for i in range(0, len(items), size)]


def multi_query_retrieve(
    queries: dict[str, SearchQuery],
    semantic_k: int,
    keyword_k: int,
    top_k: int,
    *,
    regulation_ids: list[str] | None = None,
    index: KeywordIndex | None = None,
    new_session: Callable[[], requests.Session] | None = None,
) -> list[QueryRetrieval]:
    """Run hybrid search separately for every supplied query.

    Args:
        queries: Queries keyed by their previously assigned IDs.
        semantic_k: Semantic candidate limit per query.
        keyword_k: BM25 candidate limit per query.
        top_k: Final evidence limit per query.
        regulation_ids: Optional restriction shared by both search methods.
        index: Reusable BM25 index.
        new_session: Makes one Databricks session per concurrent batch, because
            a session is not safe to share between threads.

    Returns:
        One outcome per input in insertion order. A failure belongs only to the
        queries it affects. ``seconds`` is the time of the query's batch.

    Raises:
        ValueError: If a limit is less than one.
    """
    if min(semantic_k, keyword_k, top_k) < 1:
        raise ValueError("Search limits must be at least 1")
    if regulation_ids == []:
        return [QueryRetrieval(query_id, query, [], 0.0) for query_id, query in queries.items()]
    if new_session is None:
        import requests
        new_session = requests.Session

    limits = get_search_limits()
    searches = [_Search(query_id, query) for query_id, query in queries.items()]
    progress("retrieving", 0, len(searches))
    sessions: SimpleQueue = SimpleQueue()
    opened = [new_session() for _ in range(limits.concurrency)]
    for session in opened:
        sessions.put(session)

    def run(batch: list[_Search]) -> None:
        start = perf_counter()
        session = sessions.get()
        try:
            _find(batch, session, semantic_k, keyword_k, regulation_ids, index)
        finally:
            sessions.put(session)
            for search in batch:
                search.seconds = perf_counter() - start
            progress("retrieving", len(batch))

    try:
        map_in_order(run, _batches(searches, limits.batch_size), limits.concurrency)
    finally:
        for session in opened:
            session.close()

    rows, unread = _read_chunks(
        list(dict.fromkeys(chunk_id for search in searches for chunk_id, _ in search.matches)),
        limits.concurrency,
    )
    return [_outcome(search, rows, unread, top_k) for search in searches]


def _find(
    batch: list[_Search], session: requests.Session, semantic_k: int, keyword_k: int,
    regulation_ids: list[str] | None, index: KeywordIndex | None,
) -> None:
    """Fill in each query's semantic matches and keyword hits, or its error."""
    start = perf_counter()
    try:
        vectors = embed_queries([search.query.query for search in batch], session=session)
    except Exception as exc:
        vectors = [exc] * len(batch)
    record("embedding", call_ms=(perf_counter() - start) * 1000)
    ready: list[tuple[_Search, list[float]]] = []
    for search, vector in zip(batch, vectors, strict=True):
        if isinstance(vector, Exception):
            search.error = vector
        else:
            ready.append((search, vector))

    def semantic(group: list[tuple[_Search, list[float]]]) -> None:
        began = perf_counter()
        found = semantic_matches([vector for _, vector in group], semantic_k, regulation_ids=regulation_ids)
        record("semantic_search", calls=1, call_ms=(perf_counter() - began) * 1000)
        for (search, _), matches in zip(group, found, strict=True):
            search.matches = matches

    if ready:
        try:
            semantic(ready)
        except DatabaseQueryError:
            # Permanent for this batch: find out which queries it belongs to.
            for item in ready:
                try:
                    semantic([item])
                except Exception as exc:
                    item[0].error = exc
        except Exception as exc:
            for search, _ in ready:
                search.error = exc

    for search in batch:
        if search.error is None:
            start = perf_counter()
            try:
                search.keyword = keyword_search(
                    search.query.query, top_k=keyword_k, index=index, regulation_ids=regulation_ids,
                )
            except Exception as exc:
                search.error = exc
            record("keyword_search", calls=1, call_ms=(perf_counter() - start) * 1000)


def _read_chunks(ids: list[str], limit: int) -> tuple[dict[str, SearchResult], dict[str, Exception]]:
    """Read each matched passage once, however many queries found it."""
    rows: dict[str, SearchResult] = {}
    unread: dict[str, Exception] = {}

    def read(group: list[str]) -> list[SearchResult] | Exception:
        try:
            return fetch_chunks(group)
        except Exception as exc:
            return exc

    start = perf_counter()
    groups = _batches(ids, max(1, -(-len(ids) // limit)))
    for group, result in zip(groups, map_in_order(read, groups, limit), strict=True):
        if isinstance(result, Exception):
            unread.update(dict.fromkeys(group, result))
        else:
            rows.update((row.chunk_id, row) for row in result)
    record("passages", calls=len(groups), passages=len(rows), wall_ms=(perf_counter() - start) * 1000)
    return rows, unread


def _outcome(
    search: _Search, rows: dict[str, SearchResult], unread: dict[str, Exception], top_k: int,
) -> QueryRetrieval:
    """Rank one query's evidence from its own two candidate lists."""
    error = search.error or next((unread[key] for key, _ in search.matches if key in unread), None)
    results: list[HybridResult] = []
    if error is None:
        # A passage withdrawn since the search is no longer eligible evidence.
        kept = [(key, score) for key, score in search.matches if key in rows]
        # Each query gets its own copy, because queries can share a passage.
        semantic = [
            replace(rows[key], rank=rank, similarity_score=score)
            for rank, (key, score) in enumerate(kept, start=1)
        ]
        results = fuse(semantic, search.keyword)[:top_k]
        event("rag", "compliance.results", query_id=search.query_id, origins=len(search.query.origins), hits=[
            {"chunk_id": hit.chunk_id, "final_rank": hit.final_rank, "rrf_score": hit.rrf_score}
            for hit in results
        ])
    else:
        # Raw provider diagnostics may contain query text or credentials.
        event("rag", "compliance.failed", query_id=search.query_id, stage="Hybrid search",
              error=type(error).__name__, code=getattr(error, "safe_code", None))
    record("search", queries=1, failed=int(error is not None))
    return QueryRetrieval(
        search.query_id, search.query, results, search.seconds,
        None if error is None else f"Hybrid search failed ({type(error).__name__})",
    )
