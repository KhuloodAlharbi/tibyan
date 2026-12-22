"""Send model serving requests without exposing provider diagnostics."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from .config import ServingSettings
from .errors import EndpointError
from .events import event
from .metrics import record
from .retry import RETRYABLE_STATUSES, Transient, retry_after_seconds, with_retries

if TYPE_CHECKING:
    import requests


def invoke_endpoint(
    settings: ServingSettings,
    payload: dict[str, object],
    *,
    session: requests.Session | None,
    timeout: int | tuple[int, int],
    operation: str,
) -> dict[str, Any]:
    """Post one batch through the caller's session and return a JSON object.

    Timeouts, lost connections, throttling and server errors are retried.

    Raises:
        EndpointError: On a timeout, transport failure or non-success status.
        ValueError: If the response is not a JSON object.
    """
    import requests

    post = session.post if session is not None else requests.post
    # Set by the last attempt, because the raised error holds no response.
    retry_after: float | None = None

    def send() -> requests.Response:
        nonlocal retry_after
        retry_after = None
        try:
            response = post(
                f"https://{settings.host}/serving-endpoints/{settings.endpoint}/invocations",
                headers={"Authorization": f"Bearer {settings.token}"},
                json=payload,
                timeout=timeout,
                allow_redirects=False,
            )
        except requests.Timeout:
            raise EndpointError(f"{operation} endpoint timed out", safe_code="TIMEOUT") from None
        except requests.ConnectionError:
            raise EndpointError(f"{operation} endpoint could not be reached", safe_code="NETWORK") from None
        except requests.RequestException:
            raise EndpointError(f"{operation} endpoint could not be reached", safe_code="REQUEST") from None
        status = response.status_code
        if not 200 <= status < 300:
            if status in RETRYABLE_STATUSES:
                retry_after = retry_after_seconds(response.headers.get("Retry-After"))
            raise EndpointError(f"{operation} endpoint returned HTTP {status}", safe_code=f"HTTP_{status}")
        return response

    def classify(exc: Exception) -> Transient | None:
        code = exc.safe_code if isinstance(exc, EndpointError) else ""
        if code == "TIMEOUT":
            return Transient(code, limit=1)
        if code == "NETWORK" or code in {f"HTTP_{status}" for status in RETRYABLE_STATUSES}:
            return Transient(code, wait=retry_after)
        return None

    def on_retry(attempt: int, failure: Transient) -> None:
        event("rag", "endpoint.retry", operation=operation, attempt=attempt, code=failure.code)
        record(operation.lower(), retries=1)

    response = with_retries(send, classify, on_retry)
    try:
        body = response.json()
    except ValueError:
        raise ValueError(f"Invalid {operation} endpoint JSON") from None
    if not isinstance(body, dict):
        raise ValueError(f"Expected {operation} endpoint JSON object")
    return body
