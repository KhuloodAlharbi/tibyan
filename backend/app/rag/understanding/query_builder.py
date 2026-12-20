"""Build and merge clause-driven and requirement-driven regulatory queries.

Part 6 of notebooks/01_core_retrieval.ipynb compares source quotations and
query text without changing Arabic spelling, punctuation or diacritics.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Literal

from ...llm.client import ask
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


def build_clause_queries(
    clauses: list[Clause], document_id: str, document_type: str, request_type: str,
    *, client: ChatOpenAI | None = None,
) -> tuple[list[SearchQuery], list[str]]:
    """Generate regulatory questions from verified document clauses.

    Args:
        clauses: Clauses with document-scoped IDs and original wording.
        document_id: Submission owning these clauses.
        client: Optional shared LLM client.
        document_type: Type of submitted document.
        request_type: Request context supplied with the document.

    Returns:
        Clause-linked queries and validation issues, both empty for no clauses.

    Raises:
        ConfigurationError: If LLM settings are missing.
        RuntimeError: If structured query generation fails.
    """
    if not clauses:
        return [], []
    listing = "\n\n".join(f"[{c.clause_id}]\n{c.text}" for c in clauses)
    batch = ask(
        QueryBatch,
        CLAUSE_QUERY_PROMPT,
        f"Document type: {document_type}\nRequest type: {request_type}\n\nClauses:\n{listing}",
        client=client,
    )
    return to_search_queries(batch, {c.clause_id for c in clauses}, "clause", document_id)


def build_requirement_queries(
    requirements: list[RegulatoryRequirement], document_id: str, document_type: str,
    *, client: ChatOpenAI | None = None,
) -> tuple[list[SearchQuery], list[str]]:
    """Generate outsourcing queries for requirements matching the document type.

    Args:
        requirements: Verified obligations and their regulatory quotations.
        document_id: Submission to which these requirements apply.
        client: Optional shared LLM client.
        document_type: Document type used to select applicable requirements.

    Returns:
        Requirement-linked queries and issues, both empty when none apply.

    Raises:
        ConfigurationError: If LLM settings are missing.
        RuntimeError: If structured query generation fails.
    """
    applicable = [r for r in requirements if document_type in r.document_types]
    if not applicable:
        return [], []
    listing = "\n\n".join(
        f"[{r.requirement_id}]\nRequirement: {r.text}\nOriginal regulatory text: {r.source_text}"
        for r in applicable
    )
    batch = ask(
        QueryBatch,
        REQUIREMENT_QUERY_PROMPT,
        f"Document type: {document_type}\nRequest type: outsourcing\n\nRequirements:\n{listing}",
        client=client,
    )
    return to_search_queries(
        batch, {r.requirement_id for r in applicable}, "requirement", document_id
    )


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
