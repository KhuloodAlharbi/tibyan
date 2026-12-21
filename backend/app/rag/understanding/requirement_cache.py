"""Persist verified regulatory requirements across outsourcing requests.

This wraps Part 6 extraction from 01_core_retrieval.ipynb. Only regulatory
data is stored. Submission text and generated queries remain request-local.
"""

from __future__ import annotations

import json
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from typing import TYPE_CHECKING

from pydantic import BaseModel, Field

from ...infrastructure.config import REQUIREMENTS_CACHE_DIR
from ...infrastructure.cache import digest
from ..models import SearchResult
from ..repository import fetch_regulation_chunks
from .models import RegulatoryRequirement
from .query_builder import normalize
from .requirements import extract_requirements

if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


class _CacheEntry(BaseModel):
    """A regulation ID and its nonempty list of validated requirements."""

    regulation_id: str
    requirements: list[RegulatoryRequirement] = Field(min_length=1)
    # The passages they were extracted from. Older files do not have it.
    source_digest: str | None = None


_creation_lock = Lock()


def _source_digest(chunks: list[SearchResult]) -> str:
    """Identify the exact regulation text requirements were extracted from."""
    return digest(*(part for chunk in chunks for part in (chunk.chunk_id, chunk.chunk_text)))


def _still_supported(entry: _CacheEntry, chunks: list[SearchResult]) -> bool:
    """Whether every citation of an entry saved without a digest still holds."""
    texts = {chunk.chunk_id: normalize(chunk.chunk_text) for chunk in chunks}
    return all(
        all(chunk_id in texts for chunk_id in item.source_chunk_ids)
        and normalize(item.source_text) in " ".join(texts[chunk_id] for chunk_id in item.source_chunk_ids)
        for item in entry.requirements
    )


def _read_entry(path: Path, regulation_id: str) -> _CacheEntry:
    """Validate a stored entry.

    Args:
        path: JSON file for the selected regulation.
        regulation_id: Expected owner of this entry.

    Returns:
        The entry, with requirements in their original order.

    Raises:
        OSError: If the file is missing or unreadable.
        ValueError: If the cache is invalid or belongs to another regulation.
    """
    try:
        entry = _CacheEntry.model_validate_json(path.read_text(encoding="utf-8"), strict=True)
    except ValueError:
        raise ValueError("Invalid requirements cache. Check the stored JSON.") from None
    if entry.regulation_id != regulation_id:
        raise ValueError("Requirements cache belongs to another regulation.")
    return entry


def _write_entry(path: Path, entry: _CacheEntry) -> None:
    """Publish complete UTF-8 JSON atomically from the same directory.

    Args:
        path: Destination file for the selected regulation.
        entry: Successfully validated extraction.

    Returns:
        None.

    Raises:
        OSError: If storage creation, writing or publication fails.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    stream = NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, delete=False
    )
    temporary = Path(stream.name)
    try:
        with stream:
            json.dump(entry.model_dump(mode="json"), stream, ensure_ascii=False, indent=2)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def get_requirements(
    regulation_id: str,
    *,
    cache_dir: Path = REQUIREMENTS_CACHE_DIR,
    client: ChatOpenAI | None = None,
) -> tuple[list[RegulatoryRequirement], list[str]]:
    """Reuse stored requirements while the regulation's text is unchanged.

    Args:
        regulation_id: Exact regulation ID, hashed only for a safe filename.
        cache_dir: Persistent directory shared across requests.
        client: LLM client used only for a missing entry.

    Returns:
        Requirements and extraction issues. Partial results may be used by
        the current request but are never persisted.

    Raises:
        ValueError: If an existing entry fails validation.
        OSError: If the cache cannot be read or written.
        TibyanError: If database access or configuration fails.
        RuntimeError: If extraction fails.
    """
    path = cache_dir / (sha256(regulation_id.encode("utf-8")).hexdigest() + ".json")
    chunks = fetch_regulation_chunks(regulation_id)
    current = _source_digest(chunks)
    # One extraction at a time: a waiting request then finds the new file.
    with _creation_lock:
        try:
            entry = _read_entry(path, regulation_id)
        except FileNotFoundError:
            entry = None
        if entry is not None and entry.source_digest is None and _still_supported(entry, chunks):
            entry.source_digest = current
            _write_entry(path, entry)
        if entry is not None and entry.source_digest == current:
            return entry.requirements, []
        requirements, issues = extract_requirements(regulation_id, client=client, chunks=chunks)
        if requirements and not issues:
            _write_entry(path, _CacheEntry(
                regulation_id=regulation_id, requirements=requirements, source_digest=current,
            ))
        return requirements, issues
