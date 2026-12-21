"""Identify what compliance retrieval currently runs on.

A caller keeps earlier results only while this value is unchanged. It covers
this package's code (prompts included), the model and embedding endpoint names,
and the cached requirements. No credential is part of it.
"""

from __future__ import annotations

from hashlib import sha256
from pathlib import Path

from .config import REQUIREMENTS_CACHE_DIR, get_embedding_settings, get_llm_settings
from .errors import ConfigurationError


def _digest(files: list[Path], root: Path) -> str:
    """Hash file names and contents in a stable order."""
    result = sha256()
    for path in sorted(files):
        result.update(path.relative_to(root).as_posix().encode("utf-8"))
        result.update(path.read_bytes().replace(b"\r\n", b"\n"))
    return result.hexdigest()


_APP_DIR = Path(__file__).resolve().parents[1]
# Taken once, so it describes the code this process loaded.
_CODE = _digest(list(_APP_DIR.rglob("*.py")), _APP_DIR)


def compliance_fingerprint(cache_dir: Path = REQUIREMENTS_CACHE_DIR) -> str | None:
    """Return the current fingerprint, or None if it cannot be established.

    Args:
        cache_dir: Where extracted requirements are cached.

    Returns:
        A hex digest, or None when settings or cache files cannot be read.
    """
    try:
        llm = get_llm_settings()
        embedding = get_embedding_settings()
        cached = _digest(list(cache_dir.glob("*.json")), cache_dir) if cache_dir.is_dir() else ""
    except (ConfigurationError, OSError):
        return None
    parts = [_CODE, llm.model, embedding.endpoint, str(embedding.dimensions), cached]
    return sha256("\n".join(parts).encode("utf-8")).hexdigest()
