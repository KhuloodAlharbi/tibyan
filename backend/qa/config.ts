// Settings for the regulations Q&A (search + answer). All from env vars:
// see frontend/.env.example. Never log the tokens.

import "server-only";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} (see .env.example).`);
  return value;
}

export const qaConfig = {
  /** Same as the Databricks pipeline (common/config, stage 03). */
  embeddingQueryInstruction:
    "Instruct: Given a question about Saudi financial and data-protection regulations, " +
    "retrieve the regulation passages that answer it\nQuery: ",
  /** Chunks sent to the model, best first */
  topK: 10,
  /**
   * Cosine similarity (0 to 1). Below this a chunk isn't used. Only a floor:
   * with this embedding model even unrelated questions score about 0.6, so
   * the chat model decides whether the passages answer the question.
   */
  minScore: Number(process.env.QA_MIN_SCORE ?? 0.5),
};

export function databricksSettings() {
  return {
    host: required("DATABRICKS_HOST")
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, ""),
    token: required("DATABRICKS_TOKEN"),
    endpoint:
      process.env.EMBEDDING_ENDPOINT || "databricks-qwen3-embedding-0-6b",
    dims: Number(process.env.EMBEDDING_DIMS ?? 1024),
  };
}

/** Chat model, OpenAI-compatible. LLM_BASE_URL is optional. */
export function llmSettings() {
  return {
    baseUrl: (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(
      /\/+$/,
      "",
    ),
    apiKey: required("LLM_API_KEY"),
    model: process.env.LLM_MODEL || "gpt-4o-mini",
  };
}
