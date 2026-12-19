// Turns a question into a vector with the Databricks embedding endpoint,
// exactly as the retrieval notebook does (embed_query).

import "server-only";

import { databricksSettings, qaConfig } from "./config";

/** The question's vector: instruction + question, checked, L2-normalized. */
export async function embedQuery(
  question: string,
  signal?: AbortSignal,
): Promise<number[]> {
  const { host, token, endpoint, dims } = databricksSettings();

  const response = await fetch(
    `https://${host}/serving-endpoints/${encodeURIComponent(endpoint)}/invocations`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        input: [qaConfig.embeddingQueryInstruction + question],
      }),
      signal: signal ?? AbortSignal.timeout(60_000),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    throw new Error(`Embedding endpoint returned HTTP ${response.status}`);
  }

  const body = (await response.json()) as {
    data?: { embedding?: unknown }[];
  };
  const vector = body.data?.[0]?.embedding;
  if (
    !Array.isArray(vector) ||
    vector.length !== dims ||
    !vector.every((x) => typeof x === "number" && Number.isFinite(x))
  ) {
    throw new Error(`Embedding endpoint returned an invalid vector`);
  }

  const norm = Math.hypot(...vector);
  if (norm === 0) throw new Error("Embedding endpoint returned a zero vector");
  return vector.map((x) => x / norm);
}
