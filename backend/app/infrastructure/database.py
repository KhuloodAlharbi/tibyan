"""Pool read-only PostgreSQL connections and fetch dictionary rows.

Extracted from Part 1 of 01_core_retrieval.ipynb. The repository supplies
trusted SQL and separate parameters. This module owns connection setup,
transaction cleanup and the boundary for PostgreSQL errors.
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager
from typing import Any

import certifi
import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool, PoolClosed, PoolTimeout, TooManyRequests

from .config import DatabaseSettings, get_database_settings
from .events import event, operation
from .errors import DatabaseConnectionError, DatabaseQueryError
from .metrics import record
from .retry import Transient, with_retries


# FastAPI opens one scope per worker before serving requests. Standalone
# callers can use open_database_pool() to share connections across reads.
_pool: ConnectionPool | None = None


# Failures of the connection or server, not of the query: connection exceptions
# (class 08), shutdowns, too many connections, serialization and deadlock.
_TRANSIENT_STATES = {"57P01", "57P02", "57P03", "53300", "40001", "40P01"}
_POOL_ERRORS = (PoolTimeout, PoolClosed, TooManyRequests)


class _ReadOnlyConnection(psycopg.Connection):
    """Configure every new physical connection before the pool can lend it."""

    @classmethod
    def connect(cls, conninfo: str = "", **kwargs: Any) -> _ReadOnlyConnection:
        """Enable read-only transactions and sanitize pool retry diagnostics.

        Args:
            conninfo: Psycopg connection string, empty for keyword configuration.
            **kwargs: Verified TLS and database connection parameters.

        Returns:
            A read-only connection.

        Raises:
            psycopg.OperationalError: If connection setup fails.
        """
        connection = None
        try:
            connection = super().connect(conninfo, **kwargs)
            connection.read_only = True
            return connection
        except (psycopg.Error, OSError):
            if connection is not None:
                connection.close()
            # Psycopg's background workers log failed connection attempts.
            raise psycopg.OperationalError("Read-only connection setup failed.") from None


def _connection_options(settings: DatabaseSettings) -> dict[str, Any]:
    """Build verified TLS options shared by pooled and standalone connections.

    Args:
        settings: Validated PostgreSQL settings.

    Returns:
        Keyword arguments for the driver, including credentials.
    """
    return {
        "host": settings.host,
        "port": settings.port,
        "dbname": settings.dbname,
        "user": settings.user,
        "password": settings.password,
        "sslmode": "verify-full",
        "sslrootcert": certifi.where(),
        "connect_timeout": settings.connect_timeout,
    }


@contextmanager
def open_database_pool() -> Iterator[ConnectionPool]:
    """Start a worker pool and close it even if later startup steps fail.

    Yields:
        The pool after its minimum number of connections is ready.

    Raises:
        ConfigurationError: If required settings are invalid.
        DatabaseConnectionError: If startup times out or a pool is already active.
    """
    global _pool
    if _pool is not None:
        raise DatabaseConnectionError("Database pool is already active.")
    with operation("db", "pool.initialize") as details:
        pool = _start_pool()
        details.update(min_size=pool.min_size, max_size=pool.max_size)
    _pool = pool
    try:
        yield pool
    finally:
        _pool = None
        pool.close()
        event("db", "pool.closed")


def _start_pool() -> ConnectionPool:
    """Open a pool and release it on failed initialization."""
    settings = get_database_settings()
    pool = ConnectionPool(
        connection_class=_ReadOnlyConnection,
        kwargs=_connection_options(settings),
        min_size=settings.pool_min_size,
        max_size=settings.pool_max_size,
        timeout=settings.pool_timeout,
        max_idle=settings.pool_max_idle,
        max_lifetime=settings.pool_max_lifetime,
        open=False,
    )
    try:
        try:
            pool.open(wait=True, timeout=settings.pool_timeout)
        except (psycopg.Error, OSError):
            raise DatabaseConnectionError("Could not initialize the database pool.") from None
        return pool
    except BaseException:
        pool.close()
        raise


def get_connection() -> psycopg.Connection:
    """Open a dedicated read-only connection for standalone use outside the pool.

    Returns:
        An open connection. The caller must close it or use a with block.

    Raises:
        ConfigurationError: If PostgreSQL settings are missing or invalid.
        DatabaseConnectionError: If connection or read-only setup fails.
    """
    try:
        return _ReadOnlyConnection.connect(**_connection_options(get_database_settings()))
    except (psycopg.Error, OSError):
        raise DatabaseConnectionError("Could not open a read-only database connection.") from None


def fetch_all(
    query: str,
    params: Mapping[str, Any] | Sequence[Any] | None = None,
) -> list[dict[str, Any]]:
    """Execute a parameterized read and return the connection after the transaction.

    Args:
        query: Trusted SQL using named or positional psycopg placeholders.
        params: Separate bound values, or None for a query without placeholders.

    Returns:
        Rows keyed by column name in database order, or an empty list.

    Raises:
        ConfigurationError: If database settings are invalid.
        DatabaseConnectionError: If connection setup fails.
        DatabaseQueryError: If execution, fetching or transaction cleanup fails.
    """
    with operation("db", "read", pooled=_pool is not None) as details:
        try:
            rows = with_retries(lambda: _read(query, params), _classify, _on_retry)
        except _POOL_ERRORS as exc:
            raise DatabaseConnectionError(
                "Could not borrow a database connection.", safe_code=type(exc).__name__,
            ) from None
        except psycopg.Error as exc:
            failure = _classify(exc)
            if failure is not None:
                raise DatabaseConnectionError(
                    "The database connection was lost.", safe_code=failure.code,
                ) from None
            raise DatabaseQueryError(
                "Could not retrieve database rows.", safe_code=exc.sqlstate or type(exc).__name__,
            ) from None
        details["rows"] = len(rows)
        return rows


def _classify(exc: Exception) -> Transient | None:
    """Tell a lost connection from a query that would fail again."""
    # Pool errors are OperationalErrors too, but have already waited.
    if not isinstance(exc, psycopg.Error) or isinstance(exc, _POOL_ERRORS):
        return None
    state = exc.sqlstate
    if state is None:
        # The driver noticed it, so the server sent no code.
        lost = isinstance(exc, (psycopg.OperationalError, psycopg.InterfaceError))
        return Transient("CONNECTION_LOST") if lost else None
    return Transient(state) if state.startswith("08") or state in _TRANSIENT_STATES else None


def _on_retry(attempt: int, failure: Transient) -> None:
    """Log the driver's code and replace any other dead pooled connections."""
    event("db", "read.retry", attempt=attempt, code=failure.code)
    record("database", retries=1)
    if _pool is not None:
        _pool.check()


def _read(
    query: str, params: Mapping[str, Any] | Sequence[Any] | None,
) -> list[dict[str, Any]]:
    """Run a read once. It is read-only, so running it again is safe."""
    pool = _pool
    # Both contexts commit on success and roll back on failure. Only a
    # standalone connection closes its physical socket after each read.
    scope = pool.connection() if pool is not None else get_connection()
    with scope as connection, connection.cursor(row_factory=dict_row) as cursor:
        cursor.execute(query, params)
        return cursor.fetchall()
