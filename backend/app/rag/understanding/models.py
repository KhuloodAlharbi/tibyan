"""Represent both evidence paths in Part 6 of 01_core_retrieval.ipynb.

Structured drafts are checked against submitted pages or regulatory chunks.
Validated items carry source references into query construction.
"""

from typing import Literal

from pydantic import BaseModel, Field, model_validator


DocumentType = Literal[
    "contract", "practice_license", "commercial_registration", "risk_assessment", "other"
]


class Page(BaseModel):
    """A source page with its original page number and footer-free body text."""

    page_number: int
    content: str


class SubmittedDocument(BaseModel):
    """Validated pages in source order with document identity and request context.

    The caller supplies document_type and request_type because the processed
    records only identify the generic supporting-document category.
    """

    document_id: str
    document_type: str
    request_type: str
    pages: list[Page]


class Clause(BaseModel):
    """A verified clause with a document-scoped ID, original wording and source page."""

    clause_id: str
    text: str
    page_number: int


class RegulatoryRequirement(BaseModel):
    """An obligation with its ID, applicable document types and verified quotation."""

    requirement_id: str
    text: str
    document_types: list[DocumentType]
    source_text: str
    source_chunk_ids: list[str]


class QueryOrigin(BaseModel, frozen=True):
    """One document and the exact clause or requirement that prompted a query."""

    document_id: str = Field(min_length=1)
    path: Literal["clause", "requirement"]
    clause_id: str | None = Field(default=None, min_length=1)
    requirement_id: str | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def validate_source(self) -> "QueryOrigin":
        """Check that the origin identifies one source of the declared kind.

        Returns:
            The validated origin.

        Raises:
            ValueError: If either ID conflicts with the path.
        """
        if (self.clause_id is not None) != (self.path == "clause") or (
            self.requirement_id is not None
        ) != (self.path == "requirement"):
            raise ValueError("Provide exactly the source ID matching the query path.")
        return self


class SearchQuery(BaseModel):
    """A retrieval query with the document-specific sources of its wording."""

    query: str
    origins: list[QueryOrigin] = Field(min_length=1)


class ClauseDraft(BaseModel):
    """Proposed clause wording awaiting a match against a submitted page."""

    text: str


class ClauseDrafts(BaseModel):
    """Structured response containing the proposed clauses for one document."""

    clauses: list[ClauseDraft]


class QueryItem(BaseModel):
    """Generated queries grouped under their source clause or requirement ID."""

    item_id: str
    queries: list[str]


class QueryBatch(BaseModel):
    """Structured query generation response containing one group per source item."""

    items: list[QueryItem]


class RequirementDraft(BaseModel):
    """Proposed obligation, applicable document types, quotation and cited chunks."""

    text: str
    document_types: list[DocumentType]
    source_text: str
    source_chunk_ids: list[str]


class RequirementDrafts(BaseModel):
    """Structured response containing proposed requirements for one regulation."""

    requirements: list[RequirementDraft]
