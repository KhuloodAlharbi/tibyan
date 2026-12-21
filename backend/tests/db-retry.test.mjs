// The shared query helper against a fake pg pool: nothing leaves the process.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

globalThis.fakePg = { replies: [], sent: [], listeners: {} };
globalThis.dbLogs = [];
loadBackendTs({
  pg: `
    export class Client {}
    export class Pool {
      on(event, listener) { globalThis.fakePg.listeners[event] = listener; }
      async query(text) {
        globalThis.fakePg.sent.push(text);
        const reply = globalThis.fakePg.replies.shift();
        if (reply instanceof Error) throw reply;
        return { rows: reply ?? [] };
      }
    }`,
  "./logs": "export const logEvent = (...args) => globalThis.dbLogs.push(args);",
  "node:timers/promises": "export const setTimeout = async () => {};",
});
Object.assign(process.env, { PGHOST: "h", PGDATABASE: "d", PGUSER: "u", PGPASSWORD: "test-only" });
const { query } = await import("../db.ts");

const failure = (code, message = "private detail") => Object.assign(new Error(message), code && { code });
const lost = () => failure(null, "Connection terminated unexpectedly");
beforeEach(() => { fakePg.replies = []; fakePg.sent = []; dbLogs.length = 0; });

test("a read on a lost connection is sent again, and the cause is logged", async () => {
  fakePg.replies = [lost(), failure("ECONNRESET"), [{ a: 1 }]];
  assert.deepEqual(await query("SELECT 1"), [{ a: 1 }]);
  assert.equal(fakePg.sent.length, 3);
  assert.deepEqual(dbLogs.filter(([, name]) => name === "next.query.retry").map(([, , f]) => f.code),
    ["CONNECTION_LOST", "ECONNRESET"]);
});

test("retries are bounded", async () => {
  fakePg.replies = [lost(), lost(), lost(), lost()];
  await assert.rejects(query("SELECT 1"), /terminated/);
  assert.equal(fakePg.sent.length, 3);
});

for (const text of [
  "UPDATE requests SET a = 1", "INSERT INTO t VALUES (1)", "WITH x AS (DELETE FROM t RETURNING 1) SELECT 1",
  "SELECT 'REQ-' || nextval('request_number_seq')", "SELECT setval('request_number_seq', 1, true)",
  "SELECT 1 FROM requests FOR UPDATE", "SELECT pg_try_advisory_lock(1)",
]) {
  test(`never sent twice: ${text}`, async () => {
    fakePg.replies = [lost()];
    await assert.rejects(query(text), /terminated/);
    assert.equal(fakePg.sent.length, 1);
  });
}

test("a permanent error is not retried and only its code is logged", async () => {
  fakePg.replies = [failure("42P01")];
  await assert.rejects(query("SELECT 1"));
  assert.equal(fakePg.sent.length, 1);
  assert.equal(dbLogs.at(-1)[2].code, "42P01");
  assert.doesNotMatch(JSON.stringify(dbLogs), /private detail/);
});

test("an idle connection closing is logged instead of being uncaught", () => {
  fakePg.listeners.error(failure("ECONNRESET"));
  assert.deepEqual(dbLogs.at(-1), ["db", "next.connection.failed", { code: "ECONNRESET" }]);
});
