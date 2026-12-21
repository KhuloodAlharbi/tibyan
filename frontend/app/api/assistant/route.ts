import { askAssistant } from "@backend/assistant/ask";
import { askSchema } from "@backend/assistant/types";
import { requestConfig } from "@backend/config/requests";
import { logEvent } from "@backend/logs";

/**
 * POST a form with the question (`ask`, JSON) and maybe a document (`file`).
 * Returns the answer as a stream of events, one JSON object per line.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const ask = askSchema.safeParse(parseJson(form?.get("ask")));
  const file = form?.get("file") ?? null;
  if (!ask.success || typeof file === "string") return refuse();
  // Assessments are on the request's page, not in the chat.
  if (ask.data.analysis_id) return refuse();
  if (
    file &&
    (file.size === 0 ||
      file.size > requestConfig.files.maxBytes ||
      !(requestConfig.files.mimeTypes as readonly string[]).includes(file.type))
  ) {
    return refuse();
  }

  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort());
  const events = askAssistant(ask.data, file, stop.signal);
  const responder = {
    responder: "general_qa",
    request_id: /^REQ-\d+$/.test(ask.data.request_id ?? "") ? ask.data.request_id : undefined,
  };
  const encoder = new TextEncoder();
  await logEvent("llm", "assistant.answer.start", responder);

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await events.next();
      if (done) controller.close();
      else {
        if (value.type === "done" || value.type === "error") {
          await logEvent("llm", value.type === "done" ? "assistant.answer.done" : "assistant.answer.failed", responder);
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      }
    },
    // The user pressed Stop or left the page: stop the API call too.
    cancel() {
      stop.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // Stops proxies from holding back the stream.
      "X-Accel-Buffering": "no",
    },
  });
}

const refuse = () => new Response(null, { status: 400 });

function parseJson(value: FormDataEntryValue | null | undefined): unknown {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
