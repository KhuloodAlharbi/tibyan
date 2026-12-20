"""Send model serving requests without exposing provider diagnostics."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from .config import ServingSettings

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

    Raises:
        RuntimeError: On a timeout, transport failure or non-success status.
        ValueError: If the response is not a JSON object.
    """
    import requests

    post = session.post if session is not None else requests.post
    try:
        response = post(
            f"https://{settings.host}/serving-endpoints/{settings.endpoint}/invocations",
            headers={"Authorization": f"Bearer {settings.token}"},
            json=payload,
            timeout=timeout,
            allow_redirects=False,
        )
    except requests.Timeout:
        raise RuntimeError(f"{operation} endpoint timed out") from None
    except requests.RequestException:
        raise RuntimeError(f"{operation} endpoint could not be reached") from None
    if not 200 <= response.status_code < 300:
        raise RuntimeError(f"{operation} endpoint returned HTTP {response.status_code}")
    try:
        body = response.json()
    except ValueError:
        raise ValueError(f"Invalid {operation} endpoint JSON") from None
    if not isinstance(body, dict):
        raise ValueError(f"Expected {operation} endpoint JSON object")
    return body
