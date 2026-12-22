"""The compliance fingerprint changes with whatever retrieval runs on."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.infrastructure.fingerprint import compliance_fingerprint

# Placeholder values: no service is contacted.
SETTINGS = {
    "LLM_MODEL": "model-a",
    "LLM_API_KEY": "test-only",
    "DATABRICKS_HOST": "example.invalid",
    "DATABRICKS_TOKEN": "test-only",
    "EMBEDDING_ENDPOINT": "embedding-a",
    "EMBEDDING_DIMS": "1024",
}


class FingerprintTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.cache = Path(folder.name)

    def value(self, **changes):
        with patch.dict(os.environ, {**SETTINGS, **changes}):
            return compliance_fingerprint(self.cache)

    def test_is_stable_and_follows_models_and_cached_requirements(self):
        first = self.value()
        self.assertEqual(first, self.value())
        self.assertNotEqual(first, self.value(LLM_MODEL="model-b"))
        self.assertNotEqual(first, self.value(EMBEDDING_ENDPOINT="embedding-b"))
        (self.cache / "requirements.json").write_text("{}", encoding="utf-8")
        self.assertNotEqual(first, self.value())

    def test_credentials_are_not_part_of_it(self):
        self.assertEqual(self.value(), self.value(LLM_API_KEY="other", DATABRICKS_TOKEN="other"))

    def test_missing_settings_give_none(self):
        self.assertIsNone(self.value(LLM_MODEL=""))


if __name__ == "__main__":
    unittest.main()
