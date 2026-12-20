"""Offline checks for log lifecycle, separation and output handling."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from app.infrastructure import database
from app.infrastructure.events import event, open_logs
from app.llm.client import ask
from app.rag.understanding.models import ClauseDrafts


class LoggingTests(unittest.TestCase):
    """Exercise the logs with synthetic data only."""

    def setUp(self) -> None:
        """Create an isolated log directory."""
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name) / "logs"

    def records(self, name: str) -> list[str]:
        """Read synthetic events."""
        text = (self.directory / (name + ".log")).read_text(encoding="utf-8")
        return text.splitlines()

    def test_restart(self) -> None:
        """Append once per event across two lifetimes."""
        for i in range(2):
            with open_logs(self.directory):
                event("rag", "search.start", index=i)
        rows = self.records("rag")
        self.assertEqual(len(rows), 2)
        for i, row in enumerate(rows):
            self.assertIn(f"UTC [INFO] [RAG] Starting hybrid search | Index {i}", row)
        self.assertEqual(
            {path.name for path in self.directory.iterdir()},
            {"db.log", "rag.log", "llm.log"},
        )
        self.assertEqual(self.records("db"), [])
        self.assertEqual(self.records("llm"), [])

    def test_pool(self) -> None:
        """Capture pool lifecycle and counts without SQL or parameters."""
        pool = Mock(min_size=1, max_size=5)
        with open_logs(self.directory), patch.object(database, "_start_pool", return_value=pool):
            with database.open_database_pool(), patch.object(database, "_read", return_value=[{}]):
                database.fetch_all("excluded", ["excluded"])
        rows = self.records("db")
        self.assertEqual(len(rows), 5)
        self.assertIn("Database pool ready", rows[1])
        self.assertIn("Database read completed", rows[3])
        self.assertIn("1 row | ", rows[3])
        self.assertIn("Database pool closed", rows[4])
        self.assertNotIn("excluded", str(rows))
        pool.close.assert_called_once()
        self.assertFalse(self.records("rag"))

    def test_output(self) -> None:
        """Preserve Arabic output and suppress prompts and sensitive fields."""
        client = Mock()
        text = "\u0628\u0646\u062f\n2"
        client.with_structured_output.return_value.invoke.return_value = ClauseDrafts(
            clauses=[{"text": text}]
        )
        with open_logs(self.directory):
            ask(ClauseDrafts, "excluded", "excluded", client=client)
            event("llm", "structured.done", output="password: excluded")
        rows = self.records("llm")
        self.assertIn(text.splitlines()[0], " ".join(rows))
        self.assertTrue(any(row.startswith(" ") and row.strip() == "2" for row in rows))
        self.assertIn("Details redacted", rows[-1])
        self.assertNotIn("excluded", str(rows))

    def test_failed_initialization(self) -> None:
        """Suppress diagnostic text on failure."""
        with open_logs(self.directory), patch.object(
            database, "_start_pool", side_effect=RuntimeError("excluded")
        ):
            with self.assertRaises(RuntimeError), database.open_database_pool():
                self.fail("unexpected pool")
        rows = self.records("db")
        self.assertIn("[ERROR] [DB] Database pool initialization failed", rows[-1])
        self.assertFalse((self.directory / "error.log").exists())
        self.assertFalse((self.directory / "warning.log").exists())
        self.assertNotIn("excluded", str(rows))

    def test_category_severities(self) -> None:
        """Keep info, warnings and errors together in their category."""
        with open_logs(self.directory):
            event("rag", "search.start")
            event("rag", "search.skipped", reason="no_candidates")
            event("rag", "compliance.failed")
        rows = self.records("rag")
        self.assertEqual(len(rows), 3)
        self.assertIn("[INFO] [RAG] Starting hybrid search", rows[0])
        self.assertIn("[WARNING] [RAG] Hybrid search skipped | Reason no candidates", rows[1])
        self.assertIn("[ERROR] [RAG] Compliance query failed", rows[2])
        self.assertFalse((self.directory / "warning.log").exists())
        self.assertFalse((self.directory / "error.log").exists())
