"""Centralize runtime settings and retrieval defaults for Tibyan.

Parts 1, 3–6 of 01_core_retrieval.ipynb configure PostgreSQL, query embeddings,
ranking and structured LLM calls. Startup fills missing process settings from
the optional backend .env file. Imports perform no configuration lookup.
"""

import os
from dataclasses import dataclass, field
from pathlib import Path

from .errors import ConfigurationError


# Standalone searches default to five hits. Hybrid candidate limits and
# final result limits remain explicit arguments.
DEFAULT_SEARCH_TOP_K = 5
DEFAULT_RRF_K = 60
EMBEDDING_TIMEOUT_SECONDS = 60
# The slowest extraction measured took 55 s. The SDK default is 10 minutes.
LLM_TIMEOUT_SECONDS = 180
BACKEND_DIR = Path(__file__).resolve().parents[2]
REQUIREMENTS_CACHE_DIR = BACKEND_DIR / ".cache" / "requirements"


def load_runtime_environment() -> None:
    """Load backend/.env at startup without overriding existing process settings.

    Returns:
        None. Missing files leave the process environment unchanged.

    Raises:
        ConfigurationError: If the file is unreadable or incorrectly encoded.
    """
    from dotenv import load_dotenv

    try:
        load_dotenv(dotenv_path=BACKEND_DIR / ".env", override=False, encoding="utf-8-sig")
    except (OSError, UnicodeError):
        raise ConfigurationError("Unable to load backend configuration.") from None


@dataclass(frozen=True, repr=False)
class DatabaseSettings:
    """PostgreSQL connection settings and per-worker pool limits in seconds."""

    host: str
    port: int
    dbname: str
    user: str
    password: str = field(repr=False)
    connect_timeout: int = 10
    pool_min_size: int = 1
    pool_max_size: int = 5
    pool_timeout: int = 10
    pool_max_idle: int = 300
    pool_max_lifetime: int = 3600


@dataclass(frozen=True, repr=False)
class ServingSettings:
    """Connection details for a Databricks model serving endpoint."""

    host: str
    token: str = field(repr=False)
    endpoint: str


@dataclass(frozen=True, repr=False)
class EmbeddingSettings(ServingSettings):
    """Databricks serving settings and expected vector size."""

    dimensions: int


@dataclass(frozen=True, repr=False)
class LLMSettings:
    """Model name and API key for structured document understanding calls."""

    model: str
    api_key: str = field(repr=False)
    # Another OpenAI-compatible provider; None means OpenAI itself.
    base_url: str | None = None


def _required(name: str) -> str:
    """Read a required setting without altering credential whitespace.

    Args:
        name: Process environment variable name.

    Returns:
        The original nonblank value.

    Raises:
        ConfigurationError: If the variable is absent or blank.
    """
    value = os.getenv(name)
    if not value or not value.strip():
        raise ConfigurationError(f"Missing required setting: {name}")
    return value


def _positive_int(name: str, value: str) -> int:
    """Validate an integer setting without echoing invalid input.

    Args:
        name: Setting name for diagnostics.
        value: Text to parse.

    Returns:
        A positive integer.

    Raises:
        ConfigurationError: If the input is invalid or less than one.
    """
    try:
        number = int(value)
    except ValueError:
        raise ConfigurationError(f"{name} must be a positive integer.") from None
    if number < 1:
        raise ConfigurationError(f"{name} must be a positive integer.")
    return number


def get_database_settings() -> DatabaseSettings:
    """Load PostgreSQL settings for read-only retrieval.

    Returns:
        Connection settings with port 5432 when PGPORT is absent or empty.

    Raises:
        ConfigurationError: If required settings are missing or the port is invalid.
    """
    port = _positive_int("PGPORT", os.getenv("PGPORT") or "5432")
    if port > 65535:
        raise ConfigurationError("PGPORT must be between 1 and 65535.")
    return DatabaseSettings(
        host=_required("PGHOST"),
        port=port,
        dbname=_required("PGDATABASE"),
        user=_required("PGUSER"),
        password=_required("PGPASSWORD"),
    )


def _serving_settings(endpoint: str) -> ServingSettings:
    """Resolve the shared workspace and authentication for a model endpoint."""
    return ServingSettings(
        host=_required("DATABRICKS_HOST").removeprefix("https://").rstrip("/"),
        token=_required("DATABRICKS_TOKEN"),
        endpoint=endpoint,
    )


@dataclass(frozen=True)
class SearchLimits:
    """How many compliance searches run together, and how many share a request."""

    concurrency: int
    batch_size: int


def get_document_concurrency() -> int:
    """Submitted documents processed at once. Each makes its own model calls."""
    name = "COMPLIANCE_DOCUMENT_CONCURRENCY"
    return _positive_int(name, os.getenv(name) or "2")


def get_search_limits() -> SearchLimits:
    """Load compliance search limits.

    Returns:
        Limits that always leave one pooled database connection free, so a long
        retrieval cannot block the chatbot.
    """
    concurrency, batch = "COMPLIANCE_SEARCH_CONCURRENCY", "COMPLIANCE_SEARCH_BATCH_SIZE"
    return SearchLimits(
        concurrency=min(_positive_int(concurrency, os.getenv(concurrency) or "4"), DatabaseSettings.pool_max_size - 1),
        batch_size=_positive_int(batch, os.getenv(batch) or "16"),
    )


def get_embedding_settings() -> EmbeddingSettings:
    """Load query embedding endpoint settings for semantic retrieval.

    Returns:
        Databricks connection details and the required vector dimensions.

    Raises:
        ConfigurationError: If a setting is missing or dimensions are invalid.
    """
    serving = _serving_settings(_required("EMBEDDING_ENDPOINT"))
    return EmbeddingSettings(
        host=serving.host,
        token=serving.token,
        endpoint=serving.endpoint,
        dimensions=_positive_int("EMBEDDING_DIMS", _required("EMBEDDING_DIMS")),
    )


def get_llm_settings() -> LLMSettings:
    """Load settings for the document understanding client.

    Returns:
        The configured model name, API key and optional provider address.

    Raises:
        ConfigurationError: If either setting is missing.
    """
    return LLMSettings(
        model=_required("LLM_MODEL"),
        api_key=_required("LLM_API_KEY"),
        base_url=os.getenv("LLM_BASE_URL", "").strip() or None,
    )
