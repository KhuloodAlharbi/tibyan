"""Build and merge clause-driven and requirement-driven regulatory queries.

Part 6 of notebooks/01_core_retrieval.ipynb compares source quotations and
query text without changing Arabic spelling, punctuation or diacritics.
"""

from __future__ import annotations

from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import TYPE_CHECKING, Literal

from ...infrastructure.cache import digest
from ...infrastructure.config import get_llm_settings
from ...infrastructure.errors import ConfigurationError
from ...infrastructure.metrics import record
from ...llm.client import StructuredRequestError, ask
from ...llm.prompts import CLAUSE_QUERY_PROMPT, REQUIREMENT_QUERY_PROMPT
from .models import Clause, QueryBatch, QueryOrigin, RegulatoryRequirement, SearchQuery

if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


def normalize(text: str) -> str:
    """Collapse whitespace for literal source and query comparisons.

    Args:
        text: Original wording from a source, draft or query.

    Returns:
        Text stripped of surrounding whitespace with internal runs replaced
        by single spaces.
    """
    return " ".join(text.split())


def to_search_queries(
    batch: QueryBatch,
    known_ids: set[str],
    path: Literal["clause", "requirement"],
    document_id: str,
) -> tuple[list[SearchQuery], list[str]]:
    """Attach generated queries to verified source IDs.

    Args:
        batch: Structured query groups returned by the LLM.
        known_ids: Source IDs supplied in this request.
        path: Origin of the source items.
        document_id: Submission being processed, supplied by the workflow.

    Returns:
        Nonblank queries in response order and issues for unknown or uncovered IDs.
    """
    queries: list[SearchQuery] = []
    issues: list[str] = []
    covered: set[str] = set()
    for item in batch.items:
        if item.item_id not in known_ids:
            issues.append(f"The model returned an unknown ID: {item.item_id}")
            continue
        origin = QueryOrigin(
            document_id=document_id,
            path=path,
            clause_id=item.item_id if path == "clause" else None,
            requirement_id=item.item_id if path == "requirement" else None,
        )
        for text in item.queries:
            text = text.strip()
            if not text:
                continue
            queries.append(SearchQuery(query=text, origins=[origin]))
            covered.add(item.item_id)

    issues.extend(f"No query generated for {i}" for i in sorted(known_ids - covered))
    return queries, issues


# The items were still searched, by their own wording.
CLAUSE_QUERIES_FAILED = "CLAUSE_QUERY_GENERATION_FAILED"
REQUIREMENT_QUERIES_FAILED = "REQUIREMENT_QUERY_GENERATION_FAILED"


def _search_by_own_text(
    queries: list[SearchQuery], issues: list[str], texts: dict[str, str],
    path: Literal["clause", "requirement"], document_id: str,
) -> None:
    """Search for every item the model wrote no query for, so none is skipped."""
    covered = {origin.clause_id or origin.requirement_id for query in queries for origin in query.origins}
    for item_id, text in texts.items():
        if item_id not in covered:
            origin = QueryOrigin(document_id=document_id, path=path, **{f"{path}_id": item_id})
            queries.append(SearchQuery(query=text, origins=[origin]))
            issues.remove(f"No query generated for {item_id}")


def _requirement_batch_path(cache_dir: Path | None, user: str) -> Path | None:
    """One file per prompt, model, document type and requirement wording.

    A changed regulation changes the requirements, and so the file.
    """
    if cache_dir is None:
        return None
    try:
        settings = get_llm_settings()
    except ConfigurationError:
        return None
    key = digest(REQUIREMENT_QUERY_PROMPT, settings.model, settings.base_url or "", user)
    return cache_dir / "queries" / f"{key}.json"


def _cached_batch(path: Path | None) -> QueryBatch | None:
    """An earlier batch for exactly this input. A damaged file is ignored."""
    try:
        return QueryBatch.model_validate_json(path.read_text(encoding="utf-8")) if path else None
    except (OSError, ValueError):
        return None


def _save_batch(path: Path, batch: QueryBatch) -> None:
    """Publish a complete file. The cache is optional, so failing is harmless."""
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as stream:
            stream.write(batch.model_dump_json())
        Path(stream.name).replace(path)
    except OSError:
        pass


def build_clause_queries(
    clauses: list[Clause], document_id: str, document_type: str, request_type: str,
    *, client: ChatOpenAI | None = None,
) -> tuple[list[SearchQuery], list[str]]:
    """Generate regulatory questions from extracted document statements.

    Args:
        clauses: Statements with document-scoped IDs and source-page references.
        document_id: Submission owning these clauses.
        client: Optional shared LLM client.
        document_type: Type of submitted document.
        request_type: Request context supplied with the document.

    Returns:
        Clause-linked queries and validation issues, both empty for no clauses.

    Raises:
        ConfigurationError: If LLM settings are missing.
    """
    if not clauses:
        return [], []
    listing = "\n\n".join(
        f"[{c.clause_id}]\n{c.text}" + (f"\nContext: {c.context}" if c.context else "") for c in clauses
    )
    failed = False
    try:
        batch = ask(
            QueryBatch,
            CLAUSE_QUERY_PROMPT,
            f"Document type: {document_type}\nRequest type: {request_type}\n\nClauses:\n{listing}",
            client=client,
            stage="clause_queries",
        )
    except StructuredRequestError:
        batch, failed = QueryBatch(items=[]), True
    queries, issues = to_search_queries(batch, {c.clause_id for c in clauses}, "clause", document_id)
    # A statement the generator left out is searched by its own wording and its context.
    own = {c.clause_id: f"{c.context}: {c.text}" if c.context else c.text for c in clauses}
    _search_by_own_text(queries, issues, own, "clause", document_id)
    return queries, ([CLAUSE_QUERIES_FAILED] if failed else []) + issues


def build_requirement_queries(
    requirements: list[RegulatoryRequirement], document_id: str, document_type: str,
    *, client: ChatOpenAI | None = None, cache_dir: Path | None = None,
) -> tuple[list[SearchQuery], list[str]]:
    """Generate outsourcing queries for requirements matching the document type.

    Args:
        requirements: Verified obligations and their regulatory quotations.
        document_id: Submission to which these requirements apply.
        client: Optional shared LLM client.
        document_type: Document type used to select applicable requirements.
        cache_dir: Where queries are kept between requests. They come only
            from regulations, never from a submission.

    Returns:
        Requirement-linked queries and issues, both empty when none apply.

    Raises:
        ConfigurationError: If LLM settings are missing.
    """
    applicable = [r for r in requirements if document_type in r.document_types]
    if not applicable:
        return [], []
    listing = "\n\n".join(
        f"[{r.requirement_id}]\nRequirement: {r.text}"
        + (f"\nOriginal regulatory text: {r.source_text}" if r.source_text else "")
        for r in applicable
    )
    user = f"Document type: {document_type}\nRequest type: outsourcing\n\nRequirements:\n{listing}"
    ids = {r.requirement_id for r in applicable}
    path = _requirement_batch_path(cache_dir, user)
    batch, failed = _cached_batch(path), False
    if batch is not None:
        record("requirement_queries", reused=1)
    else:
        try:
            batch = ask(QueryBatch, REQUIREMENT_QUERY_PROMPT, user, client=client, stage="requirement_queries")
        except StructuredRequestError:
            batch, failed = QueryBatch(items=[]), True
        # Only a batch that covers every requirement is worth keeping.
        if path is not None and not to_search_queries(batch, ids, "requirement", document_id)[1]:
            _save_batch(path, batch)
    queries, issues = to_search_queries(batch, ids, "requirement", document_id)
    _search_by_own_text(queries, issues, {r.requirement_id: r.text for r in applicable}, "requirement", document_id)
    return queries, ([REQUIREMENT_QUERIES_FAILED] if failed else []) + issues


def merge_queries(queries: list[SearchQuery]) -> list[SearchQuery]:
    """Merge whitespace-equivalent queries while retaining source links.

    Args:
        queries: Generated queries from either or both paths.

    Returns:
        New queries in first-seen order with distinct path labels and source IDs.
    """
    # Frozen origins are keys so distinct relationships retain first-seen order.
    merged: dict[str, dict[QueryOrigin, None]] = {}
    for query in queries:
        text = normalize(query.query)
        origins = merged.setdefault(text, {})
        for origin in query.origins:
            origins[origin] = None
    return [SearchQuery(query=text, origins=list(origins)) for text, origins in merged.items()]


def assign_query_ids(queries: list[SearchQuery]) -> dict[str, SearchQuery]:
    """Number the complete merged list before selecting any retrieval subset.

    Args:
        queries: Merged queries in first-seen order.

    Returns:
        An ordered mapping keyed by Q01, Q02 and subsequent one-based IDs.
    """
    return {f"Q{i:02d}": query for i, query in enumerate(queries, start=1)}
