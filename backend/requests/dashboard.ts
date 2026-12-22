// Numbers for the officer dashboard. Days are Riyadh days.

import "server-only";

import { query } from "@backend/db";

export interface DayCounts {
  /** YYYY-MM-DD */
  day: string;
  received: number;
  decided: number;
  questions: number;
}

/** Requests, decisions and chat questions per day, oldest first. */
export function dailyCounts(days: number) {
  return query<DayCounts>(
    `WITH span AS (
       SELECT generate_series(today - ($1::int - 1), today, '1 day')::date AS day
       FROM (SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date AS today) t
     )
     SELECT day::text,
       (SELECT count(*)::int FROM requests
        WHERE (submitted_at AT TIME ZONE 'Asia/Riyadh')::date = day) AS received,
       (SELECT count(*)::int FROM request_decisions
        WHERE (decided_at AT TIME ZONE 'Asia/Riyadh')::date = day) AS decided,
       (SELECT count(*)::int FROM chat_messages
        WHERE (created_at AT TIME ZONE 'Asia/Riyadh')::date = day) AS questions
     FROM span ORDER BY day`,
    [days],
  );
}

/** Average hours from submitting to the first decision, or null. */
export async function averageDecisionHours() {
  const [row] = await query<{ hours: number | null }>(
    `SELECT (extract(epoch FROM avg(d.first - r.submitted_at)) / 3600)::float8 AS hours
     FROM requests r
     JOIN (SELECT request_id, min(decided_at) AS first
           FROM request_decisions GROUP BY request_id) d USING (request_id)`,
  );
  return row.hours;
}

/** The regulations that the most answers cite, in the last `days` days. */
export function citedRegulations(days: number, limit: number) {
  return query<{ id: string; ar: string; en: string | null; answers: number }>(
    `SELECT s ->> 'regulation_id' AS id,
            max(s ->> 'regulation_title_ar') AS ar,
            max(c.en) AS en,
            count(DISTINCT m.id)::int AS answers
     FROM chat_messages m
     CROSS JOIN jsonb_array_elements(m.sources) s
     LEFT JOIN (SELECT regulation_id, max(regulation_title_en) AS en
                FROM rag.regulation_chunks GROUP BY 1) c
       ON c.regulation_id = s ->> 'regulation_id'
     WHERE (m.created_at AT TIME ZONE 'Asia/Riyadh')::date
           > (now() AT TIME ZONE 'Asia/Riyadh')::date - $1::int
     GROUP BY 1 ORDER BY answers DESC, id LIMIT $2`,
    [days, limit],
  );
}

/** The officers' latest decisions, newest first. */
export function latestDecisions(limit: number) {
  return query<{
    id: string;
    request_id: string;
    request_title: string;
    decision: string;
    decided_at: Date;
  }>(
    `SELECT d.id, d.request_id, r.request_title, d.decision, d.decided_at
     FROM request_decisions d JOIN requests r USING (request_id)
     ORDER BY d.decided_at DESC LIMIT $1`,
    [limit],
  );
}

export interface PeriodTotals {
  received: number;
  decided: number;
  questions: number;
}

/** Totals for the last `days` days, and for the same number of days before. */
export async function periodTotals(days: number) {
  const rows = await query<PeriodTotals & { current: boolean }>(
    `WITH today AS (SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date AS day),
     events AS (
       SELECT 'received' AS kind, submitted_at AS at FROM requests
       UNION ALL SELECT 'decided', decided_at FROM request_decisions
       UNION ALL SELECT 'questions', created_at FROM chat_messages
     ),
     aged AS (
       SELECT kind, today.day - (at AT TIME ZONE 'Asia/Riyadh')::date AS age
       FROM events, today WHERE at IS NOT NULL
     )
     SELECT age < $1::int AS current,
       count(*) FILTER (WHERE kind = 'received')::int AS received,
       count(*) FILTER (WHERE kind = 'decided')::int AS decided,
       count(*) FILTER (WHERE kind = 'questions')::int AS questions
     FROM aged WHERE age >= 0 AND age < 2 * $1::int GROUP BY 1`,
    [days],
  );
  const none = { received: 0, decided: 0, questions: 0 };
  return {
    current: rows.find((r) => r.current) ?? none,
    previous: rows.find((r) => !r.current) ?? none,
  };
}

/** Findings of the latest finished AI assessment of each request, counted. */
export async function assessmentFindings() {
  const [requests, findings] = await Promise.all([
    query<{ id: string }>(
      `SELECT DISTINCT request_id AS id FROM compliance_analysis
       WHERE analysis_status = 'completed'`,
    ),
    query<{
      status: string;
      severity: string | null;
      document: string;
      count: number;
    }>(
      `WITH latest AS (
         SELECT DISTINCT ON (request_id) findings FROM compliance_analysis
         WHERE analysis_status = 'completed'
         ORDER BY request_id, analysis_version DESC
       )
       SELECT f ->> 'status' AS status, f ->> 'severity' AS severity,
              f ->> 'document_type' AS document, count(*)::int AS count
       FROM latest CROSS JOIN jsonb_array_elements(findings) f
       GROUP BY 1, 2, 3`,
    ),
  ]);
  return { requests: requests.map((r) => r.id), findings };
}
