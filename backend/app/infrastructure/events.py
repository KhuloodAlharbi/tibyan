"""Append readable UTF-8 events to dedicated backend files for one worker."""

import json
import logging
import re
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from pathlib import Path
from time import perf_counter
from typing import Literal

from .config import BACKEND_DIR

Category = Literal["db", "rag", "llm"]
RIYADH_TIME = timezone(timedelta(hours=3), "UTC+03:00")
# Request ID and analysis version of the assessment being served, if any.
current_run: ContextVar[str | None] = ContextVar("current_run", default=None)
_loggers = {name: logging.getLogger(f"tibyan.files.{name}") for name in ("db", "rag", "llm")}
_sensitive = re.compile(
    r"(?i)\b(?:bearer|authorization|password|api[_ -]?key|access[_ -]?token|"
    r"secret|[a-z0-9_]+_(?:token|key|password))\b|sk-[\w-]{12,}|dapi[\da-f]{16,}|[?&]sig="
)


@contextmanager
def open_logs(directory: Path = BACKEND_DIR / "logs") -> Iterator[None]:
    """Create all files before pool startup and detach handlers on shutdown."""
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with ExitStack() as stack:
        for name, logger in _loggers.items():
            handler = logging.FileHandler(directory / f"{name}.log", mode="a", encoding="utf-8")
            stack.callback(handler.close)
            logger.propagate = False
            logger.setLevel(logging.INFO)
            logger.addHandler(handler)
            stack.callback(logger.removeHandler, handler)
        yield


_messages = {
    "startup": "Starting retrieval service",
    "ready": "Retrieval service ready",
    "shutdown": "Stopping retrieval service",
    "request.failed": "Request failed",
    "pool.initialize.start": "Opening database pool",
    "pool.initialize.done": "Database pool ready",
    "pool.initialize.failed": "Database pool initialization failed",
    "pool.closed": "Database pool closed",
    "read.start": "Reading from database",
    "read.done": "Database read completed",
    "read.failed": "Database read failed",
    "read.retry": "Retrying database read",
    "endpoint.retry": "Retrying model endpoint",
    "structured.retry": "Retrying structured request",
    "compliance.document.start": "Processing submitted document",
    "compliance.document.done": "Submitted document processed",
    "compliance.document.failed": "Submitted document failed",
    "compliance.stage": "Compliance stage total",
    "chatbot.retrieve": "Starting chatbot retrieval",
    "chatbot.results": "Chatbot hybrid results selected",
    "compliance.retrieve": "Starting compliance retrieval",
    "compliance.query": "Processing compliance query",
    "compliance.results": "Compliance hybrid results selected",
    "compliance.failed": "Compliance query failed",
    "search.start": "Starting hybrid search",
    "search.done": "Hybrid search completed",
    "search.skipped": "Hybrid search skipped",
    "structured.start": "Requesting structured output",
    "structured.done": "Structured output received",
    "structured.failed": "Structured request failed",
}


def _display(key: str, value: object) -> str:
    """Format one field, keeping multi-line content indented under its event."""
    if key == "ms":
        return f"{value} ms"
    if key == "rows":
        return f"{value} row" if value == 1 else f"{value} rows"
    label = key.removesuffix("_ms").replace("_", " ").capitalize().replace("Bm25", "BM25")
    if key.endswith("_ms"):
        return f"{label} {value} ms"
    if isinstance(value, dict):
        return label + "\n    " + "\n    ".join(
            _display(k, v).replace("\n", "\n    ") for k, v in value.items()
        )
    if isinstance(value, list):
        if not value:
            return label + " (none)"
        lines = []
        for item in value:
            if isinstance(item, dict):
                line = " | ".join(_display(k, v) for k, v in item.items())
            else:
                line = " ".join(str(item).splitlines())
            lines.append("    - " + line)
        return label + "\n" + "\n".join(lines)
    text = str(value).replace("_", " ") if key == "reason" else str(value)
    return f"{label} " + "\n      ".join(text.splitlines())


def event(category: Category, name: str, **fields: object) -> None:
    """Write events of every severity to the chronological category log."""
    logger = _loggers[category]
    if not logger.handlers:
        return
    level = logging.INFO
    if name == "request.failed" and str(fields.get("status")).startswith("4"):
        level = logging.WARNING
    elif name.endswith(".failed"):
        level = logging.ERROR
    elif name.endswith((".skipped", ".retry")):
        level = logging.WARNING

    message = _messages.get(name, name.replace(".", " ").capitalize())
    if (run := current_run.get()) is not None:
        message += f" | Run {run}"
    if _sensitive.search(json.dumps(fields, ensure_ascii=False)):
        message += " | Details redacted"
    else:
        # Keep timings on the header and place structured output below it.
        for key, value in sorted(fields.items(), key=lambda pair: isinstance(pair[1], (dict, list))):
            if value is not None:
                separator = "\n  " if isinstance(value, (dict, list)) else " | "
                message += separator + _display(key, value)
    stamp = datetime.now(RIYADH_TIME).strftime("%Y-%m-%d %H:%M:%S %Z")
    severity = logging.getLevelName(level)
    line = f"{stamp} [{severity}] [{category.upper()}] {message}"
    logger.log(level, "%s", line)


@contextmanager
def operation(category: Category, name: str, **fields: object) -> Iterator[dict[str, object]]:
    """Time a call and log its result fields or just the failure class."""
    start = perf_counter()
    event(category, name + ".start", **fields)
    output: dict[str, object] = {}
    try:
        yield output
    except Exception as exc:
        event(category, name + ".failed", **fields, error=type(exc).__name__,
              code=getattr(exc, "safe_code", None),
              ms=round((perf_counter() - start) * 1000, 1))
        raise
    else:
        event(category, name + ".done", **fields, **output,
              ms=round((perf_counter() - start) * 1000, 1))
