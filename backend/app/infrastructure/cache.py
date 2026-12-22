"""Keep a bounded number of recent results in this process's memory."""

from collections import OrderedDict
from hashlib import sha256
from threading import Lock
from typing import Generic, TypeVar

Value = TypeVar("Value")


def digest(*parts: str) -> str:
    """Hash text parts so that no two different lists give the same key."""
    result = sha256()
    for part in parts:
        data = part.encode("utf-8")
        result.update(len(data).to_bytes(8, "big") + data)
    return result.hexdigest()


class RecentCache(Generic[Value]):
    """Drop the least recently used entry when full. Safe across threads."""

    def __init__(self, size: int) -> None:
        self._size = size
        self._lock = Lock()
        self._entries: OrderedDict[str, Value] = OrderedDict()

    def get(self, key: str) -> Value | None:
        with self._lock:
            if key not in self._entries:
                return None
            self._entries.move_to_end(key)
            return self._entries[key]

    def put(self, key: str, value: Value) -> None:
        with self._lock:
            self._entries[key] = value
            self._entries.move_to_end(key)
            while len(self._entries) > self._size:
                self._entries.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
