"""Define safe errors for configuration and read-only regulatory data access.

These errors let callers distinguish setup, connection and query failures
without forwarding driver diagnostics from Part 1 of 01_core_retrieval.ipynb.
"""


class TibyanError(Exception):
    """Base application error with a message that excludes sensitive details."""

    def __init__(self, message: str = "", *, safe_code: str | None = None) -> None:
        super().__init__(message)
        # A fixed code such as a SQLSTATE, safe to log.
        self.safe_code = safe_code


class ConfigurationError(TibyanError):
    """A required setting is missing or invalid. Messages identify names only."""


class DatabaseConnectionError(TibyanError):
    """PostgreSQL could not establish a verified, read-only connection."""


class DatabaseQueryError(TibyanError):
    """A read or its transaction failed. Messages omit SQL and parameters."""


class EndpointError(RuntimeError):
    """A model serving request failed. The code is a status or failure class."""

    def __init__(self, message: str, *, safe_code: str) -> None:
        super().__init__(message)
        self.safe_code = safe_code
