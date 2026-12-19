// Turns a question into a vector with the Databricks embedding endpoint,
// exactly as the retrieval notebook does (embed_query).

import "server-only";

import { databricksSettings, qaConfig } from "./config";

/** The question's vector: instruction + question, checked, L2-normalized. */
export async function embedQuery(question: string, signal?: AbortSignal) {
  return (await embedQueries([question], signal))[0];
}

/** Several queries in one call, in the same order. */
export async function embedQueries(
  queries: string[],
  signal?: AbortSignal,
): Promise<number[][]> {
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
        input: queries.map((q) => qaConfig.embeddingQueryInstruction + q),
      }),
      signal: signal ?? AbortSignal.timeout(60_000),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    throw new Error(`Embedding endpoint returned HTTP ${response.status}`);
  }

  const body = (await response.json()) as {
    data?: { index?: number; embedding?: unknown }[];
  };
  const data = [...(body.data ?? [])].sort(
    (a, b) => (a.index ?? 0) - (b.index ?? 0),
  );
  if (data.length !== queries.length) {
    throw new Error("Embedding endpoint returned the wrong number of vectors");
  }
  return data.map(({ embedding: vector }) => {
    if (
      !Array.isArray(vector) ||
      vector.length !== dims ||
      !vector.every((x) => typeof x === "number" && Number.isFinite(x))
    ) {
      throw new Error("Embedding endpoint returned an invalid vector");
    }
    const norm = Math.hypot(...vector);
    if (norm === 0)
      throw new Error("Embedding endpoint returned a zero vector");
    return vector.map((x: number) => x / norm);
  });
}
