// Which typed questions run an officer action.
import assert from "node:assert/strict";
import test from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

test("typed requests for a report or solutions", async () => {
  loadBackendTs({});
  const { commandOf } = await import("../compliance-agent/intent.ts");
  const cases = {
    "Generate Compliance Report": "report",
    "Please create the report.": "report",
    "Suggest Remediation Solutions": "recommendations",
    "give me recommendations": "recommendations",
    "أنشئ تقرير الالتزام": "report",
    "من فضلك اقترح حلولاً": "recommendations",
    "report?": "unclear",
    "generate a report with recommendations": "unclear",
    "What does the report say about access control?": null,
    "Why is the contract non-compliant?": null,
    "ما الحلول التي ذكرها العقد للنزاعات؟": null,
  };
  for (const [question, expected] of Object.entries(cases)) {
    assert.equal(commandOf(question), expected, question);
  }
});
