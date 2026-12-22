"""Repeat one failed external operation a bounded number of times.

Callers decide which failures are transient. A permanent failure, or a wait the
provider asks for that is too long, ends the attempts at once.
"""

from collections.abc import Callable
from dataclasses import dataclass
from time import sleep
from typing import TypeVar

Result = TypeVar("Result")

RETRY_DELAYS = (0.5, 2.0)
MAX_RETRY_WAIT_SECONDS = 10.0
RETRYABLE_STATUSES = frozenset({429, 500, 502, 503, 504})


@dataclass(frozen=True)
class Transient:
    """A failure that may pass if tried again. The code is safe to log."""

    code: str
    # Seconds the provider asked for, such as a Retry-After header.
    wait: float | None = None
    # Lower for slow failures, so that waiting stays bounded.
    limit: int = len(RETRY_DELAYS)


def retry_after_seconds(value: str | None) -> float | None:
    """Read a Retry-After header given in seconds. Dates are ignored."""
    return float(value) if value and value.strip().isdigit() else None


def with_retries(
    call: Callable[[], Result],
    classify: Callable[[Exception], Transient | None],
    on_retry: Callable[[int, Transient], None],
) -> Result:
    """Return the first success, or raise the last failure unchanged.

    Args:
        call: The single operation to repeat. It must be safe to run twice.
        classify: Returns None for a failure that must not be retried.
        on_retry: Told the one-based retry number before each wait.
    """
    retries = 0
    while True:
        try:
            return call()
        except Exception as exc:
            failure = classify(exc)
            if (failure is None or retries >= min(failure.limit, len(RETRY_DELAYS))
                    or (failure.wait or 0) > MAX_RETRY_WAIT_SECONDS):
                raise
            on_retry(retries + 1, failure)
            sleep(max(failure.wait or 0, RETRY_DELAYS[retries]))
        retries += 1
