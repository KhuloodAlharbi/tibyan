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
from .models import RegulatoryRequirement
from .requirements import extract_requirements

if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


class _CacheEntry(BaseModel):
    """A regulation ID and its nonempty list of validated requirements."""

    regulation_id: str
    requirements: list[RegulatoryRequirement] = Field(min_length=1)


_creation_lock = Lock()


def _read_entry(path: Path, regulation_id: str) -> list[RegulatoryRequirement]:
    """Validate stored requirements without fetching regulatory chunks.

    Args:
        path: JSON file for the selected regulation.
        regulation_id: Expected owner of this entry.

    Returns:
        The original ordered requirements with citation fields intact.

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
    return entry.requirements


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
    """Reuse stored requirements or extract once on a cache miss.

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
    try:
        return _read_entry(path, regulation_id), []
    except FileNotFoundError:
        pass

    # A concurrent request in this worker may have populated the missing file.
    with _creation_lock:
        try:
            return _read_entry(path, regulation_id), []
        except FileNotFoundError:
            requirements, issues = extract_requirements(regulation_id, client=client)
        if requirements and not issues:
            entry = _CacheEntry(regulation_id=regulation_id, requirements=requirements)
            _write_entry(path, entry)
        return requirements, issues
