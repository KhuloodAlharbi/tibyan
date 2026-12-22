// PostgreSQL access. Signs in with PGPASSWORD if set, otherwise with an
// Entra token. Never log the password or the token.

import "server-only";

import { setTimeout as delay } from "node:timers/promises";

import { DefaultAzureCredential } from "@azure/identity";
import { Client, Pool, type QueryResultRow } from "pg";

import { logEvent } from "./logs";

const SCOPE = "https://ossrdbms-aad.database.windows.net/.default";

function settings() {
  const host = process.env.PGHOST;
  const database = process.env.PGDATABASE;
  const user = process.env.PGUSER;

  if (!host || !database || !user) {
    throw new Error("Set PGHOST, PGDATABASE and PGUSER (see .env.example).");
  }

  return { host, database, user, port: Number(process.env.PGPORT ?? 5432) };
}

// One pool per process, kept across dev reloads.
const g = globalThis as typeof globalThis & { tibyanDb?: Pool };

function password(): string | (() => Promise<string>) {
  const fixed = process.env.PGPASSWORD;
  if (fixed) return fixed;

  const credential = new DefaultAzureCredential();
  return async () => (await credential.getToken(SCOPE)).token;
}

function pool() {
  if (!g.tibyanDb) {
    g.tibyanDb = new Pool({
      ...settings(),
      password: password(),
      ssl: { rejectUnauthorized: true },
      max: 5,
      // Keep unused connections for 5 minutes (default 10 s): opening one
      // (network, TLS, sign-in) costs about a second, so pages stay fast
      // between clicks.
      idleTimeoutMillis: 5 * 60_000,
      // Stops idle connections being silently dropped by the network.
      keepAlive: true,
    });
    // An idle connection the server or network closed. The pool replaces it;
    // without a listener the event would be an uncaught error.
    g.tibyanDb.on("error", (error) =>
      void logEvent("db", "next.connection.failed", { code: errorCode(error) }));
    void logEvent("db", "next.pool.created");
  }

  return g.tibyanDb;
}

const CONNECTION_CODES = new Set(["ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNREFUSED", "EAI_AGAIN"]);
/** Shutdowns, too many connections, serialization and deadlock. */
const TRANSIENT_STATES = new Set(["57P01", "57P02", "57P03", "53300", "40001", "40P01"]);
const RETRY_DELAYS_MS = [200, 1_000];

/** A code safe to log: a SQLSTATE or a known socket error. Never the message. */
function errorCode(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (CONNECTION_CODES.has(code) || /^[0-9A-Z]{5}$/.test(code)) return code;
  // The driver gives no code when the server closes the socket.
  return error instanceof Error && /^(Connection terminated|Client has encountered a connection error)/.test(error.message)
    ? "CONNECTION_LOST"
    : "UNKNOWN";
}

function isTransient(code: string) {
  return code === "CONNECTION_LOST" || CONNECTION_CODES.has(code) || TRANSIENT_STATES.has(code) || code.startsWith("08");
}

/** Only a plain read is safe to send twice: a lost write may have been saved. */
function isRead(text: string) {
  return /^\s*SELECT\b/i.test(text) && !/\b(nextval|setval|pg_\w*lock\w*|for\s+(no\s+key\s+)?update)\b/i.test(text);
}

/** Always pass values as params, never inside the text. */
export async function query<T extends QueryResultRow>(
  text: string,
  params: unknown[] = [],
) {
  const start = Date.now();
  for (let retries = 0; ; retries++) {
    try {
      const result = await pool().query<T>(text, params);
      void logEvent("db", "next.query.done", { rows: result.rows.length, ms: Date.now() - start });
      return result.rows;
    } catch (error) {
      const code = errorCode(error);
      if (retries >= RETRY_DELAYS_MS.length || !isTransient(code) || !isRead(text)) {
        void logEvent("db", "next.query.failed", { code, ms: Date.now() - start });
        throw error;
      }
      void logEvent("db", "next.query.retry", { code, attempt: retries + 1 });
      await delay(RETRY_DELAYS_MS[retries]);
    }
  }
}

/** All queries are saved, or none if `fn` throws. */
export async function transaction<T>(
  fn: (run: typeof query) => Promise<T>,
): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(async (text, params = []) => {
      const r = await client.query(text, params);
      return r.rows;
    });
    await client.query("COMMIT");
    void logEvent("db", "next.transaction.committed");
    return result;
  } catch (error) {
    void logEvent("db", "next.transaction.failed");
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** The owner connection is independent of the query pool used by agent nodes.
 * Disconnecting releases the lock, including after a worker exits. */
export async function withAnalysisOwner<T>(
  analysisId: string,
  work: (run: typeof query, signal: AbortSignal) => Promise<T>,
): Promise<T | null> {
  const client = new Client({ ...settings(), password: password(), ssl: { rejectUnauthorized: true } });
  // Queries on a lost session fail. Never reconnect a worker under the old lock.
  const owner = new AbortController();
  client.on("error", () => owner.abort());
  client.on("end", () => owner.abort());
  await client.connect();
  try {
    const lock = await client.query(
      "SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS owned", [analysisId],
    );
    if (!lock.rows[0].owned) return null;
    return await work(async (sql, params = []) => (await client.query(sql, params)).rows, owner.signal);
  } finally {
    await client.end();
  }
}
