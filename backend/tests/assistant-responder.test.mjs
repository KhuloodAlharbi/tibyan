import assert from "node:assert/strict";
import { test } from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const handler = (name) => `export async function* ${name}() {
  yield { type: "text", text: "${name}" };
  yield { type: "done" };
}`;
loadBackendTs({
  "@backend/assistant/ask": handler("askAssistant"),
  "@backend/assistant/types": 'export { askSchema } from "' + new URL("../assistant/types.ts", import.meta.url).href + '";',
  "@backend/config/requests": "export const requestConfig = {};",
  "@backend/logs": "export const logEvent = (...args) => globalThis.answerLogs.push(args);",
});
const { POST } = await import("../../frontend/app/api/assistant/route.ts");
const version = "00000000-0000-4000-8000-000000000000";

async function post(analysisId) {
  globalThis.answerLogs = [];
  const form = new FormData();
  form.set("ask", JSON.stringify({
    question: "Sample question", history: [], language: "ar", documents: [],
    request_id: "REQ-001", regulation_ids: null, analysis_id: analysisId,
  }));
  return POST(new Request("http://localhost", { method: "POST", body: form }));
}

test("the chat answers general questions and logs who answered", async () => {
  const response = await post(null);
  assert.match(await response.text(), /askAssistant/);
  const fields = { responder: "general_qa", request_id: "REQ-001" };
  assert.deepEqual(globalThis.answerLogs, [
    ["llm", "assistant.answer.start", fields],
    ["llm", "assistant.answer.done", fields],
  ]);
});

test("the chat refuses questions about an assessment", async () => {
  assert.equal((await post(version)).status, 400);
  assert.deepEqual(globalThis.answerLogs, []);
});
