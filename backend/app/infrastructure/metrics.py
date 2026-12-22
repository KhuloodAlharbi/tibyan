"""Count calls, tokens, retries and time per stage of one compliance retrieval.

Outside a collected run every function here does nothing, so the chatbot is
unaffected. Only numbers are kept, never document text.
"""

import re
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from threading import Lock
from time import perf_counter

from .events import current_run, event

RUN_HEADER = "X-Tibyan-Run"
METRICS_HEADER = "X-Tibyan-Metrics"
_run_label = re.compile(r"[\w-]{1,64}/v\d{1,6}", re.ASCII)


class RunMetrics:
    """Totals per stage. Safe to update from several threads."""

    def __init__(self) -> None:
        self._lock = Lock()
        self.stages: dict[str, dict[str, float]] = {}
        # What the officer is shown while waiting: phase, items done, items in all.
        self.progress: tuple[str, int, int] | None = None

    def add(self, stage: str, **values: float) -> None:
        """Add numbers to a stage's totals."""
        with self._lock:
            totals = self.stages.setdefault(stage, {})
            for name, value in values.items():
                totals[name] = round(totals.get(name, 0) + value, 1)


_metrics: ContextVar[RunMetrics | None] = ContextVar("metrics", default=None)


# Runs in progress by label, read by the progress endpoint.
_active: dict[str, RunMetrics] = {}


def progress(phase: str, done: int, total: int | None = None) -> None:
    """Start a phase (with its total), or add finished items to it."""
    metrics = _metrics.get()
    if metrics is None:
        return
    with metrics._lock:
        if total is not None:
            metrics.progress = (phase, done, total)
        elif metrics.progress is not None and metrics.progress[0] == phase:
            metrics.progress = (phase, metrics.progress[1] + done, metrics.progress[2])


def current_progress(run: str) -> tuple[str, int, int] | None:
    """The phase of a run in progress, or None."""
    metrics = _active.get(run)
    return metrics.progress if metrics is not None else None


def record(stage: str, **values: float) -> None:
    """Add to the current run's totals, if there is one."""
    metrics = _metrics.get()
    if metrics is not None:
        metrics.add(stage, **values)


@contextmanager
def timed(stage: str) -> Iterator[None]:
    """Record a step's elapsed time, including when it fails."""
    start = perf_counter()
    try:
        yield
    finally:
        record(stage, wall_ms=(perf_counter() - start) * 1000)


@contextmanager
def collect_metrics(run: str | None) -> Iterator[RunMetrics]:
    """Label this request's log lines and log its totals when it ends.

    Args:
        run: Request ID and analysis version, such as "REQ-038/v2". Anything
            of another shape is ignored rather than logged.
    """
    label = run if run and _run_label.fullmatch(run) else None
    metrics = RunMetrics()
    run_token, metrics_token = current_run.set(label), _metrics.set(metrics)
    if label is not None:
        _active[label] = metrics
    try:
        yield metrics
    finally:
        if label is not None and _active.get(label) is metrics:
            del _active[label]
        for stage, totals in metrics.stages.items():
            event("rag", "compliance.stage", stage=stage, **totals)
        _metrics.reset(metrics_token)
        current_run.reset(run_token)
