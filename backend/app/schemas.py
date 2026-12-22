"""Define HTTP contracts for chatbot and outsourcing evidence retrieval.

These schemas expose the results of Parts 3–7 of 01_core_retrieval.ipynb
without coupling the workflows or the TypeScript adapter to FastAPI.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .infrastructure.config import DEFAULT_SEARCH_TOP_K


Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class RetrievalOptions(BaseModel):
    """Shared candidate limits, final per-query limit and optional evidence scope."""

    model_config = ConfigDict(extra="forbid", strict=True)

    semantic_k: int = Field(default=10, ge=1)
    keyword_k: int = Field(default=10, ge=1)
    top_k: int = Field(default=DEFAULT_SEARCH_TOP_K, ge=1)
    regulation_ids: list[Identifier] | None = Field(default=None, max_length=100)


class ChatbotRequest(RetrievalOptions):
    """A single question using the existing QA route's text limit."""

    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class DocumentPaths(BaseModel):
    """One processed, container-relative pages.jsonl path per outsourcing document."""

    model_config = ConfigDict(extra="forbid", strict=True)

    contract: str
    practice_license: str
    commercial_registration: str
    risk_assessment: str

    @field_validator("*")
    @classmethod
    def validate_path(cls, value: str) -> str:
        """Accept raw blob names without URL components or traversal.

        Args:
            value: A path relative to the configured Azure container.

        Returns:
            The original blob path.

        Raises:
            ValueError: If the path does not identify a processed pages file.
        """
        parts = value.split("/")
        if (
            len(parts) < 2
            or parts[-1] != "pages.jsonl"
            or any(part in {"", ".", ".."} for part in parts)
            or any(char in value for char in "\\:?#%")
            or not value.isprintable()
        ):
            raise ValueError("Expected a container-relative path ending in /pages.jsonl")
        return value

    @model_validator(mode="after")
    def distinct_documents(self) -> "DocumentPaths":
        """Reject repeated paths before contacting storage.

        Returns:
            The validated document paths.

        Raises:
            ValueError: If two document types reference the same blob.
        """
        paths = self.model_dump().values()
        if len(set(paths)) != len(paths):
            raise ValueError("Each document must have a distinct path")
        return self


class ComplianceRequest(RetrievalOptions):
    """A requirement-source regulation and the four processed submissions."""

    regulation_id: Identifier = Field(description="Source of the cached requirements")
    documents: DocumentPaths


class Evidence(BaseModel):
    """Ranked passage retaining raw PDF block references and source identifiers."""

    model_config = ConfigDict(from_attributes=True)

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
    # Keep both block_refs formats, file references, document_id and chunk_index.
    metadata: dict[str, Any] | None
    rank: int = Field(description="Position after reciprocal rank fusion")
    final_rank: int
    similarity_score: float | None = None
    keyword_score: float | None = None
    rrf_score: float | None = None
    semantic_rank: int | None = None
    keyword_rank: int | None = None


class ChatbotResponse(BaseModel):
    """Hybrid evidence for the requested question in final order."""

    hits: list[Evidence]


class OriginResponse(BaseModel):
    """Document-specific source of one generated question."""

    model_config = ConfigDict(from_attributes=True)
    document_id: str
    path: Literal["clause", "requirement"]
    clause_id: str | None
    requirement_id: str | None


class QueryResponse(BaseModel):
    """Generated text and its origins within the current document."""

    model_config = ConfigDict(from_attributes=True)
    query: str
    origins: list[OriginResponse]


class QueryEvidence(BaseModel):
    """One timed search with an independent ranking or a per-query failure."""

    model_config = ConfigDict(from_attributes=True)
    query_id: str
    query: QueryResponse
    results: list[Evidence]
    seconds: float
    error: str | None


class ClauseResponse(BaseModel):
    """Extracted statement and its original source-page references."""

    model_config = ConfigDict(from_attributes=True)
    clause_id: str
    text: str
    page_number: int
    page_numbers: list[int] = Field(default_factory=list)
    # Verbatim wording found on the page by code (None if not found), and the
    # heading or sentence the provision depends on.
    quote: str | None = None
    context: str | None = None
    kind: str | None = None


class RequirementResponse(BaseModel):
    """Shared regulatory obligation with its original quotation and chunk IDs."""

    model_config = ConfigDict(from_attributes=True)
    requirement_id: str
    text: str
    document_types: list[str]
    source_text: str
    source_chunk_ids: list[str]


class DocumentEvidence(BaseModel):
    """One submission's clauses, applicable requirements and query results."""

    model_config = ConfigDict(from_attributes=True)
    document_id: str
    document_type: str
    clauses: list[ClauseResponse]
    requirement_ids: list[str]
    retrievals: list[QueryEvidence]
    issues: list[str]
    # Valid statements left out of clause review (e.g. identity), by kind
    skipped_statements: dict[str, int] = Field(default_factory=dict)


class ComplianceResponse(BaseModel):
    """Request-level requirements and evidence grouped by submitted document."""

    model_config = ConfigDict(from_attributes=True)
    regulation_id: str
    requirements: list[RequirementResponse]
    documents: list[DocumentEvidence]
    issues: list[str]


class HealthResponse(BaseModel):
    """Worker status after retrieval resources have initialized."""

    status: Literal["ok"] = "ok"
    compliance_fingerprint: str | None = None


class ErrorResponse(BaseModel):
    """Safe failure detail without submitted content or provider diagnostics."""

    detail: str
