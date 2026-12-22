"""Offline tests of selected notebook cells; never call Databricks, OCR or Azure."""
import ast
import json
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[2] / "notebooks" / "pipeline"
SLOTS = ("contract", "risk_assessment", "commercial_registration", "practice_license")
RAW = "raw/requests/submitted_documents/"


def cell(name, index):
    notebook = json.loads((ROOT / name).read_text(encoding="utf-8"))
    return "".join(notebook["cells"][index]["source"])


def function(name, index, function_name, variables):
    tree = ast.parse(cell(name, index))
    definition = next(item for item in tree.body if isinstance(item, ast.FunctionDef) and item.name == function_name)
    exec(compile(ast.Module(body=[definition], type_ignores=[]), name, "exec"), variables)
    return variables[function_name]


def documents(request_id):
    extracted = [dict(request_id=request_id, source_blob_path=f"{RAW}{request_id}/{slot}.pdf", file_sha256=slot, status="reused_existing") for slot in SLOTS]
    validated = [dict(item, quality_status="passed", output_path=f"processed/{request_id}/{slot}/pages.jsonl") for item, slot in zip(extracted, SLOTS)]
    return extracted, validated


class NotebookPipelineTests(unittest.TestCase):
    def test_python_syntax(self):
        for name in ("00_router.ipynb", "01_supporting_document_extraction.ipynb", "02_supporting_document_validation.ipynb"):
            notebook = json.loads((ROOT / name).read_text(encoding="utf-8"))
            for index, code in enumerate(notebook["cells"]):
                source = "".join(code["source"])
                if code["cell_type"] == "code" and not source.startswith("%"):
                    ast.parse(source, filename=f"{name}:{index}")

    def test_router_requires_committed_four_files(self):
        request = "REQ-037"
        folder = f"{RAW}{request}/"
        paths = [folder + slot + ".pdf" for slot in SLOTS]
        manifests = {f"raw/requests/{request}.json": {"request_id": request, "submitted_document_path": folder}}
        get_files = function("00_router.ipynb", 6, "submitted_request_files", {
            "REQUIRED_SLOTS": set(SLOTS), "read_remote_json": lambda path, default: manifests.get(path, default),
            "resolve_path": lambda path: path, "relative_path": lambda path: path,
            "list_remote_files": lambda *args, **kwargs: list(paths),
        })
        self.assertEqual(get_files(request), (sorted(paths), None))
        self.assertEqual(get_files("REQ-036")[1], "missing_submission_record")
        paths.append(folder + "contract.png")
        self.assertEqual(get_files(request)[1], "duplicate_document_slot")
        paths.pop(); paths.pop()
        self.assertEqual(get_files(request)[1], "required_documents_missing")

    def test_extraction_partial_success_runs_validation(self):
        source = cell("01_supporting_document_extraction.ipynb", 34)
        tree = ast.parse(source)
        status_check = next(item for item in tree.body if isinstance(item, ast.If))
        values = {"results": [{}], "failures": [{}]}
        exec(compile(ast.Module(body=[status_check], type_ignores=[]), "status", "exec"), values)
        self.assertEqual(values["status"], "partial_success")
        published = []
        exec(cell("01_supporting_document_extraction.ipynb", 38), dict(values, PIPELINE_RUN_ID="local-test", summary_path="mock.json", set_task_values=published.append))
        self.assertEqual(published[0]["run_validation"], "true")

    def readiness(self, extracted, failed, validated, validation_failed=()):
        build = function("02_supporting_document_validation.ipynb", 56, "build_request_readiness", {"REQUIRED_SLOTS": set(SLOTS), "remote_exists": lambda path: not path.startswith("missing"), "resolve_path": lambda path: path, "relative_path": lambda path: path})
        return {r["request_id"]: r for r in build(extracted, failed, validated, list(validation_failed))}

    def test_ready_request_independent_of_old_failed_request(self):
        extracted, validated = documents("REQ-037")
        old, _ = documents("REQ-028")
        result = self.readiness(extracted, old, validated)
        self.assertEqual(result["REQ-037"]["status"], "ready")
        self.assertEqual(result["REQ-037"]["passed_documents"], 4)
        self.assertEqual(result["REQ-028"]["status"], "not_ready")

    def test_readiness_requires_all_current_passed_outputs(self):
        extracted, validated = documents("REQ-037")
        for change in ({"quality_status": "needs_review"}, {"quality_status": "quarantined"}, {"file_sha256": "stale"}, {"output_path": "missing/pages.jsonl"}):
            with self.subTest(change=change):
                modified = [dict(validated[0], **change), *validated[1:]]
                self.assertEqual(self.readiness(extracted, [], modified)["REQ-037"]["status"], "not_ready")
        self.assertEqual(self.readiness(extracted, [], validated[:-1])["REQ-037"]["status"], "not_ready")


if __name__ == "__main__":
    unittest.main()
