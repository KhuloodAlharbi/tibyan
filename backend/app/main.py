"""Run Tibyan's retrieval API with one resource scope per worker.

FastAPI owns startup, shutdown and safe HTTP errors. The routes delegate
the notebook retrieval algorithms to the shared Python workflows.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .infrastructure.config import load_runtime_environment
from .infrastructure.dependencies import open_dependencies
from .infrastructure.errors import TibyanError
from .infrastructure.events import event, open_logs
from .routes import router
from .schemas import ErrorResponse


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Acquire the worker's resources before accepting retrieval requests.

    Args:
        application: FastAPI instance serving this worker.

    Yields:
        Control to the server until shutdown releases shared resources.

    Raises:
        Exception: Resource initialization errors prevent startup.
    """
    with open_logs():
        event("rag", "startup")
        load_runtime_environment()
        with open_dependencies() as resources:
            application.state.resources = resources
            event("rag", "ready", bm25_chunks=len(resources.index.chunks))
            try:
                yield
            finally:
                del application.state.resources
                event("rag", "shutdown")


async def safe_error(request: Request, exc: Exception) -> JSONResponse:
    """Map failures to fixed messages without echoing inputs or diagnostics.

    Args:
        request: Request supplied by FastAPI.
        exc: Failure raised during validation or retrieval.

    Returns:
        A JSON error with a status appropriate to the failure category.
    """
    if isinstance(exc, RequestValidationError):
        status, detail = 422, "Invalid retrieval request. Check the request schema."
    elif isinstance(exc, TibyanError):
        status, detail = 503, "Retrieval service unavailable."
    elif isinstance(exc, RuntimeError):
        status, detail = 502, "Retrieval operation failed."
    else:
        status, detail = 500, "Internal retrieval failure."
    event("rag", "request.failed", status=status, error=type(exc).__name__)
    return JSONResponse(status_code=status, content=ErrorResponse(detail=detail).model_dump())


app = FastAPI(title="Tibyan Retrieval API", lifespan=lifespan)
app.include_router(router)
for error_type in (RequestValidationError, TibyanError, RuntimeError, ValueError, OSError, Exception):
    app.add_exception_handler(error_type, safe_error)
