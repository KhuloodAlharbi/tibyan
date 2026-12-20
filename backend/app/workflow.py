"""Coordinate chatbot and multi-document outsourcing retrieval.

Parts 3–7 of notebooks/01_core_retrieval.ipynb provide the underlying
algorithms. Compliance requests share identical searches across documents
while keeping rankings independent for each unique question.
"""

from dataclasses import replace

from .infrastructure.dependencies import AppDependencies
from .infrastructure.events import event
from .infrastructure.storage import load_submitted_document
from .rag.models import ComplianceRetrieval, DocumentRetrieval, HybridResult
from .rag.retrieval.hybrid import hybrid_search
from .rag.retrieval.multi_query import multi_query_retrieve
from .rag.understanding.clauses import extract_clauses
from .rag.understanding.models import SearchQuery, SubmittedDocument
from .rag.understanding.query_builder import (
    assign_query_ids,
    build_clause_queries,
    build_requirement_queries,
    merge_queries,
)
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
    return [
        load_submitted_document(url, "outsourcing", kind, credential=resources.credential)
        for kind, url in blob_urls.items()
    ]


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
        RuntimeError: If extraction or query generation fails.
    """
    ids = {doc.document_id for doc in documents}
    if not documents or "" in ids or len(ids) != len(documents):
        raise ValueError("Provide documents with unique nonempty IDs.")

    requirements, issues = get_requirements(
        regulation_id, cache_dir=resources.cache_dir, client=resources.llm
    )
    groups: dict[str, DocumentRetrieval] = {}
    queries: list[SearchQuery] = []
    for doc in documents:
        clauses, extraction_issues = extract_clauses(doc, client=resources.llm)
        clause_queries, clause_issues = build_clause_queries(
            clauses, doc.document_id, doc.document_type, doc.request_type, client=resources.llm
        )
        requirement_queries, requirement_issues = build_requirement_queries(
            requirements, doc.document_id, doc.document_type, client=resources.llm
        )
        queries.extend(clause_queries)
        queries.extend(requirement_queries)
        groups[doc.document_id] = DocumentRetrieval(
            document_id=doc.document_id,
            document_type=doc.document_type,
            clauses=clauses,
            requirement_ids=[
                r.requirement_id for r in requirements if doc.document_type in r.document_types
            ],
            retrievals=[],
            issues=extraction_issues + clause_issues + requirement_issues,
        )

    unique = assign_query_ids(merge_queries(queries))
    event("rag", "compliance.retrieve", documents=len(documents), queries=len(queries),
          unique_queries=len(unique), requirements=len(requirements))
    outcomes = multi_query_retrieve(
        unique, semantic_k, keyword_k, top_k,
        regulation_ids=regulation_ids,
        index=resources.index, session=resources.session,
        keyword_pool=resources.keyword_pool,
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
