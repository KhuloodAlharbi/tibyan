"""Expose the single-query and document retrieval workflows over HTTP.

The synchronous handlers delegate Parts 3–7 of 01_core_retrieval.ipynb
to the worker's shared resources. Ranking and PDF rendering stay outside
the HTTP layer.
"""

import json
import os
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request, Response

from . import workflow
from .infrastructure.errors import ConfigurationError
from .infrastructure.fingerprint import compliance_fingerprint
from .infrastructure.metrics import METRICS_HEADER, RUN_HEADER, collect_metrics, current_progress
from .schemas import (
    ChatbotRequest,
    ChatbotResponse,
    ComplianceRequest,
    ComplianceResponse,
    DocumentPaths,
    ErrorResponse,
    HealthResponse,
)


router = APIRouter()
ERRORS = {
    422: {"model": ErrorResponse, "description": "Invalid request or processed document"},
    500: {"model": ErrorResponse, "description": "Internal retrieval failure"},
    502: {"model": ErrorResponse, "description": "Retrieval operation failed"},
    503: {"model": ErrorResponse, "description": "Required service unavailable"},
}


def _blob_urls(documents: DocumentPaths) -> dict[str, str]:
    """Resolve validated blob names under the server's Azure storage account.

    Args:
        documents: Four container-relative processed page paths.

    Returns:
        Azure HTTPS URLs keyed by outsourcing document type.

    Raises:
        ConfigurationError: If the storage destination is missing.
    """
    account = os.getenv("AZURE_STORAGE_ACCOUNT")
    container = os.getenv("AZURE_STORAGE_CONTAINER")
    if not account or not container:
        raise ConfigurationError("Missing Azure storage destination.")
    base = f"https://{account}.blob.core.windows.net/{container}"
    return {kind: f"{base}/{quote(path)}" for kind, path in documents.model_dump().items()}


@router.get("/health")
def health() -> HealthResponse:
    """Report worker liveness without calling external services.

    Returns:
        An OK response once the application has started, with the fingerprint
        of what compliance retrieval currently runs on.
    """
    return HealthResponse(compliance_fingerprint=compliance_fingerprint())


@router.get("/compliance/progress")
def compliance_progress(run: str) -> dict[str, str | int | None]:
    """Report how far a running compliance retrieval is, in counts only.

    Args:
        run: Request ID and analysis version, as sent in the run header.

    Returns:
        The phase with its done and total items. A null phase means none is known.
    """
    phase, done, total = current_progress(run) or (None, 0, 0)
    return {"phase": phase, "done": done, "total": total}


@router.post("/retrieve", responses=ERRORS)
def retrieve(body: ChatbotRequest, request: Request) -> ChatbotResponse:
    """Retrieve evidence for one chatbot question.

    Args:
        body: Question, ranking limits and optional regulation scope.
        request: HTTP request providing the shared worker resources.

    Returns:
        Final ranked hits including original citation metadata.

    Raises:
        TibyanError: If infrastructure is unavailable.
        RuntimeError: If retrieval or scoring fails.
    """
    hits = workflow.retrieve_regulations(
        query=body.question,
        resources=request.app.state.resources,
        semantic_k=body.semantic_k,
        keyword_k=body.keyword_k,
        top_k=body.top_k,
        regulation_ids=body.regulation_ids,
    )
    return ChatbotResponse.model_validate({"hits": hits})


@router.post("/compliance/retrieve", responses=ERRORS)
def retrieve_compliance(
    body: ComplianceRequest, request: Request, response: Response,
) -> ComplianceResponse:
    """Load four processed submissions and retrieve their regulatory evidence.

    Args:
        body: Document paths, source regulation and evidence search options.
        request: HTTP request providing the shared worker resources and, in a
            header, the analysis its log lines belong to.
        response: Carries the stage totals back in a header.

    Returns:
        Grouped evidence with local origins and shared requirement references.

    Raises:
        HTTPException: If document validation fails or identities conflict.
        TibyanError: If infrastructure is unavailable.
        RuntimeError: If an external operation fails.
    """
    with collect_metrics(request.headers.get(RUN_HEADER)) as metrics:
        result = _retrieve_compliance(body, request)
    response.headers[METRICS_HEADER] = json.dumps(metrics.stages)
    return result


def _retrieve_compliance(body: ComplianceRequest, request: Request) -> ComplianceResponse:
    """Load the submissions and run the compliance workflow."""
    resources = request.app.state.resources
    try:
        documents = workflow.load_outsourcing_documents(_blob_urls(body.documents), resources)
    except ValueError:
        raise HTTPException(422, "Processed document validation failed.") from None
    ids = {doc.document_id for doc in documents}
    if "" in ids or len(ids) != len(documents):
        raise HTTPException(422, "Expected distinct nonempty document IDs.")
    result = workflow.retrieve_compliance_evidence(
        documents=documents,
        regulation_id=body.regulation_id,
        resources=resources,
        semantic_k=body.semantic_k,
        keyword_k=body.keyword_k,
        top_k=body.top_k,
        regulation_ids=body.regulation_ids,
    )
    return ComplianceResponse.model_validate(result)
