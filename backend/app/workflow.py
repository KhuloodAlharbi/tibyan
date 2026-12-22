"""Coordinate chatbot and multi-document outsourcing retrieval.

Parts 3–7 of notebooks/01_core_retrieval.ipynb provide the underlying
algorithms. Compliance requests share identical searches across documents
while keeping rankings independent for each unique question.
"""

from dataclasses import replace

from .infrastructure.cache import RecentCache, digest
from .infrastructure.config import get_document_concurrency, get_llm_settings
from .infrastructure.dependencies import AppDependencies
from .infrastructure.errors import ConfigurationError
from .infrastructure.events import event, operation
from .infrastructure.metrics import progress, record, timed
from .infrastructure.parallel import map_in_order
from .infrastructure.storage import load_submitted_document
from .llm.prompts import CLAUSE_PROMPT, CLAUSE_QUERY_PROMPT
from .rag.models import ComplianceRetrieval, DocumentRetrieval, HybridResult
from .rag.retrieval.hybrid import hybrid_search
from .rag.retrieval.multi_query import multi_query_retrieve
from .rag.understanding.clauses import extract_clauses
from .rag.understanding.models import Clause, RegulatoryRequirement, SearchQuery, SubmittedDocument
from .rag.understanding.query_builder import (
    CLAUSE_QUERIES_FAILED,
    assign_query_ids,
    build_clause_queries,
    build_requirement_queries,
    merge_queries,
)
from .rag.understanding.references import expand_references
from .rag.understanding.requirement_cache import get_requirements


def retrieve_regulations(
    query: str,
    resources: AppDependencies,
    semantic_k: int,
    keyword_k: int,
    top_k: int,
    regulation_ids: list[str] | None = None,
) -> list[HybridResult]:
    """Retrieve chatbot evidence for one question.

    Args:
        query: Original user question.
        resources: Worker-owned search resources.
        semantic_k: Semantic candidate limit.
        keyword_k: BM25 candidate limit.
        top_k: Final evidence limit.
        regulation_ids: Optional restriction for both candidate lists.

    Returns:
        Evidence ordered by reciprocal rank fusion.

    Raises:
        ValueError: If retrieval limits or the embedding are invalid.
        TibyanError: If configuration or database access fails.
        RuntimeError: If embedding inference fails.
    """
    if top_k < 1:
        raise ValueError("top_k must be at least 1")
    event("rag", "chatbot.retrieve", top_k=top_k)
    candidates = hybrid_search(
        query, semantic_k, keyword_k,
        regulation_ids=regulation_ids, index=resources.index, session=resources.session,
        keyword_pool=resources.keyword_pool,
    )
    results = candidates[:top_k]
    event("rag", "chatbot.results", hits=[
        {"chunk_id": hit.chunk_id, "final_rank": hit.final_rank, "rrf_score": hit.rrf_score}
        for hit in results
    ])
    return results


def load_outsourcing_documents(
    blob_urls: dict[str, str], resources: AppDependencies
) -> list[SubmittedDocument]:
    """Read the processed submissions with a shared Azure credential.

    Args:
        blob_urls: Trusted pages.jsonl URLs keyed by submitted document type.
        resources: Worker resources containing the Azure credential.

    Returns:
        Validated documents in the supplied order.

    Raises:
        RuntimeError: If Azure cannot provide a document.
        ValueError: If a document fails page validation.
    """
    with timed("document_loading"):
        return map_in_order(
            lambda item: load_submitted_document(item[1], "outsourcing", item[0], credential=resources.credential),
            blob_urls.items(), len(blob_urls),
        )


# Extraction results of recently assessed submissions, in memory only. The key
# holds the document's ID and full text, so no other submission can match it.
_extractions: RecentCache[tuple[list[Clause], list[str], dict[str, int], list[SearchQuery], list[str]]] = RecentCache(64)


def _extraction_key(doc: SubmittedDocument) -> str | None:
    """Everything a stored extraction depends on, or None if it is unknown."""
    try:
        settings = get_llm_settings()
    except ConfigurationError:
        return None
    return digest(doc.model_dump_json(), settings.model, settings.base_url or "", CLAUSE_PROMPT, CLAUSE_QUERY_PROMPT)


def _clause_path(
    doc: SubmittedDocument, resources: AppDependencies,
) -> tuple[list[Clause], list[str], dict[str, int], list[SearchQuery], list[str]]:
    """Extract a document's statements and their queries, or reuse a complete result."""
    key = _extraction_key(doc)
    if key is not None and (known := _extractions.get(key)) is not None:
        record("clause_extraction", reused=1)
        return known
    clauses, issues, skipped = extract_clauses(doc, client=resources.llm)
    queries, query_issues = build_clause_queries(
        clauses, doc.document_id, doc.document_type, doc.request_type, client=resources.llm
    )
    result = (clauses, issues, skipped, queries, query_issues)
    # A technical failure is tried again next time.
    if key is not None and "CLAUSE_EXTRACTION_FAILED" not in issues and CLAUSE_QUERIES_FAILED not in query_issues:
        _extractions.put(key, result)
    return result


def _prepare_document(
    doc: SubmittedDocument, requirements: list[RegulatoryRequirement], resources: AppDependencies,
) -> tuple[list[SearchQuery], DocumentRetrieval]:
    """Build one submission's queries. A failed model call becomes an issue."""
    with operation("rag", "compliance.document", type=doc.document_type) as details:
        clauses, extraction_issues, skipped, clause_queries, clause_issues = _clause_path(doc, resources)
        requirement_queries, requirement_issues = build_requirement_queries(
            requirements, doc.document_id, doc.document_type,
            client=resources.llm, cache_dir=resources.cache_dir,
        )
        details.update(clauses=len(clauses), queries=len(clause_queries) + len(requirement_queries))
    progress("extracting_clauses", 1)
    return clause_queries + requirement_queries, DocumentRetrieval(
        document_id=doc.document_id,
        document_type=doc.document_type,
        clauses=clauses,
        requirement_ids=[r.requirement_id for r in requirements if doc.document_type in r.document_types],
        retrievals=[],
        issues=extraction_issues + clause_issues + requirement_issues,
        skipped_statements=skipped,
    )


def retrieve_compliance_evidence(
    documents: list[SubmittedDocument],
    regulation_id: str,
    resources: AppDependencies,
    semantic_k: int,
    keyword_k: int,
    top_k: int,
    regulation_ids: list[str] | None = None,
) -> ComplianceRetrieval:
    """Retrieve evidence once per distinct query and group it by submission.

    Args:
        documents: Processed submissions with distinct document IDs.
        regulation_id: Regulation supplying requirements for the request.
        resources: Shared clients, index and cache directory.
        semantic_k: Semantic candidate limit per query.
        keyword_k: BM25 candidate limit per query.
        top_k: Final evidence limit per query.
        regulation_ids: Optional evidence search scope, independent of the
            regulation used for requirement extraction.

    Returns:
        Shared requirements, document-specific origins and per-query evidence
        or errors. Each document receives a query at most once.

    Raises:
        ValueError: If document IDs are missing or duplicated, or cache data is invalid.
        OSError: If requirements cannot be read or persisted.
        TibyanError: If configuration or regulation loading fails.
        RuntimeError: If requirement extraction fails. A document's own failed
            model calls are recorded among its issues instead.
    """
    ids = {doc.document_id for doc in documents}
    if not documents or "" in ids or len(ids) != len(documents):
        raise ValueError("Provide documents with unique nonempty IDs.")

    requirements, issues = get_requirements(
        regulation_id, cache_dir=resources.cache_dir, client=resources.llm
    )
    # Articles a requirement names by number become requirements of their own.
    requirements, reference_issues = expand_references(requirements, resources.index.chunks)
    issues = [*issues, *reference_issues]
    progress("extracting_clauses", 0, len(documents))
    with timed("document_processing"):
        prepared = map_in_order(
            lambda doc: _prepare_document(doc, requirements, resources), documents, get_document_concurrency(),
        )
    # In submission order, whichever document finished first.
    queries = [query for found, _ in prepared for query in found]
    groups = {group.document_id: group for _, group in prepared}

    unique = assign_query_ids(merge_queries(queries))
    event("rag", "compliance.retrieve", documents=len(documents), queries=len(queries),
          unique_queries=len(unique), requirements=len(requirements))
    with timed("search"):
        outcomes = multi_query_retrieve(
            unique, semantic_k, keyword_k, top_k,
            regulation_ids=regulation_ids,
            index=resources.index,
        )
    for outcome in outcomes:
        # Copy only the query view. Evidence, timing and errors belong to the
        # one retrieval operation shared by all originating documents.
        for group in groups.values():
            local = [o for o in outcome.query.origins if o.document_id == group.document_id]
            if local:
                view = SearchQuery(query=outcome.query.query, origins=local)
                group.retrievals.append(replace(outcome, query=view))

    return ComplianceRetrieval(regulation_id, requirements, list(groups.values()), issues)
