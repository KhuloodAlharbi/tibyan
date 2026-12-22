"""Run independent work in a few threads while keeping the input order."""

from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context
from typing import TypeVar

Item = TypeVar("Item")
Result = TypeVar("Result")


def map_in_order(work: Callable[[Item], Result], items: Iterable[Item], limit: int) -> list[Result]:
    """Return one result per item, in input order, whichever finishes first.

    Each task sees the caller's context, so its log lines and metrics belong to
    the same run. The first failure is raised after every started task ends.
    """
    with ThreadPoolExecutor(max_workers=max(1, limit)) as pool:
        pending = [pool.submit(copy_context().run, work, item) for item in items]
        try:
            return [task.result() for task in pending]
        except BaseException:
            for task in pending:
                task.cancel()
            raise
