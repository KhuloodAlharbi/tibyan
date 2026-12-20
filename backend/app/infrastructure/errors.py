"""Define safe errors for configuration and read-only regulatory data access.

These errors let callers distinguish setup, connection and query failures
without forwarding driver diagnostics from Part 1 of 01_core_retrieval.ipynb.
"""


class TibyanError(Exception):
    """Base application error with a message that excludes sensitive details."""


class ConfigurationError(TibyanError):
    """A required setting is missing or invalid. Messages identify names only."""


class DatabaseConnectionError(TibyanError):
    """PostgreSQL could not establish a verified, read-only connection."""


class DatabaseQueryError(TibyanError):
    """A read or its transaction failed. Messages omit SQL and parameters."""
