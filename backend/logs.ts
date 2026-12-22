import { appendFile, mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";

// Next runs from frontend in development. Python creates these files on startup.
const cwd = process.cwd();
const riyadhClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const directory = resolve(
  cwd,
  ["frontend", "backend"].includes(basename(cwd)) ? ".." : ".",
  "backend/logs",
);
const sensitive = /\b(?:bearer|authorization|password|api[_ -]?key|access[_ -]?token|secret|[a-z0-9_]+_(?:token|key|password))\b|sk-[\w-]{12,}|dapi[\da-f]{16,}|[?&]sig=/i;

const messages: Record<string, string> = {
  "assistant.answer.start": "Assistant started answering",
  "assistant.answer.done": "Assistant answer completed",
  "assistant.answer.failed": "Assistant answer failed",
  "next.pool.created": "Next.js database pool created",
  "next.query.done": "Query completed",
  "next.query.failed": "Query failed",
  "next.transaction.committed": "Transaction committed",
  "next.transaction.failed": "Transaction failed",
  "chatbot.passages": "Chatbot passages prepared",
  "chatbot.question": "Question checked",
  "chatbot.clauses": "Clauses found in the documents",
  "chatbot.start": "Generating chatbot answer",
  "chatbot.done": "Chatbot response received",
  "chatbot.skipped": "Answer generation skipped",
  "chatbot.failed": "Answer generation failed",
  "chatbot.answer.retry": "Answer was cut off or too slow: asking again",
  "chatbot.connection.retry": "Retrying chat model connection",
  "chatbot.connection.failed": "Chat model connection failed",
  "assessment.reply.failed": "Assessment model reply not used",
  "assessment.model.call": "Assessment model replied",
  "assessment.stage.total": "Assessment stage total",
  "assessment.run.total": "Assessment run total",
  "assessment.batch": "Assessment batch answered",
  "assessment.resumed": "Interrupted assessment continued",
  "assessment.checkpoint.skipped": "Assessment checkpoint not saved",
  "assessment.tasks.done": "Assessment tasks finished",
  "next.query.retry": "Retrying query",
  "next.connection.failed": "Idle database connection lost",
};

function details(fields: Record<string, unknown>): string {
  if (sensitive.test(JSON.stringify(fields))) return " | Details redacted";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value == null || key === "output") continue;
    if (key === "ms") parts.push(value + " ms");
    else if (key === "rows") parts.push(value + (value === 1 ? " row" : " rows"));
    else {
      const label = key.replace(/_ms$/, "").replaceAll("_", " ");
      const text = Array.isArray(value) ? value.join(", ") || "none" : String(value);
      const clean = (key === "reason" ? text.replaceAll("_", " ") : text)
        .replace(/[\r\n\u2028\u2029]+/g, " ");
      parts.push(label[0].toUpperCase() + label.slice(1) + " " + clean +
        (key.endsWith("_ms") ? " ms" : ""));
    }
  }
  let result = parts.length ? " | " + parts.join(" | ") : "";
  if (typeof fields.output === "string") {
    result += "\n    " + fields.output.replace(/\r\n|[\r\n\u2028\u2029]/g, "\n    ");
  }
  return result;
}

/** Write only selected result fields. Exclude prompts, SQL and error bodies. */
export async function logEvent(
  category: "db" | "rag" | "llm",
  event: string,
  fields: Record<string, unknown> = {},
) {
  try {
    const level = event.endsWith(".failed") ? "ERROR"
      : event.endsWith(".skipped") || event.endsWith(".retry") || fields.reason || Number(fields.dropped) > 0
        ? "WARNING" : "INFO";
    const stamp = riyadhClock.format(new Date()) + " UTC+03:00";
    const line = [stamp, "[" + level + "]", "[" + category.toUpperCase() + "]",
      messages[event] ?? event].join(" ") + details(fields) + "\n";
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await appendFile(resolve(directory, category + ".log"), line, "utf8");
  } catch {
    console.warn("[tibyan] Could not append application log");
  }
}
