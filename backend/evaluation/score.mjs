// Offline scoring of one exported assessment against an answer key.
// Reads local files only: no database, storage, network or model calls.
//
//   node backend/evaluation/score.mjs --run backend/evaluation/runs/REQ-048_v1.json \
//     --key backend/evaluation/answer_key_OUT-2026-017.json \
//     [--adjudication backend/evaluation/runs/REQ-048_v1.adjudication.json] [--log backend/logs/llm.log]
//
// Matching is two-step. Code finds candidate findings for each key item (its
// anchors, after Arabic normalization, in the finding's statement, clause
// quotes, observation or gap, on one of the item's document types). The
// adjudication file then adds or removes links and classifies confirmed gaps
// outside the key. Only linked, saved gaps count as true positives (key §6).

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const GAP = new Set(["non_compliant", "partially_compliant"]);

/** Fold Arabic spelling variants so OCR text and the key compare equal. */
export function normalizeArabic(text) {
  return String(text ?? "")
    .normalize("NFKC") // presentation forms -> base letters
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "") // tashkeel and Quranic marks
    .replace(/\u0640/g, "") // tatweel
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627") // أ إ آ ٱ -> ا
    .replace(/\u0649/g, "\u064A") // ى -> ي
    .replace(/\u0629/g, "\u0647") // ة -> ه
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic-Indic digits
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0)) // Persian digits
    .replace(/[^\p{L}\p{N}\s.]/gu, " ") // punctuation (keeps decimal points)
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function outcome(finding) {
  if (GAP.has(finding.status)) return "gap";
  if (finding.status === "compliant") return "met";
  if (finding.status === "not_applicable") return "not_applicable";
  return "unresolved";
}

/** The code that explains an unresolved finding: the reviewer's, else the evaluator's fallback. */
export function reasonCode(finding) {
  if (finding.verification?.status === "rejected") return finding.verification.reason_code ?? "VERIFIER_REJECTED";
  if (finding.confirmation_needed) return "OFFICIAL_CONFIRMATION_REQUIRED";
  const fallback = /\(([A-Z][A-Z0-9_]+)\)/.exec(finding.observation ?? "");
  return fallback ? fallback[1] : null;
}

const isClause = (finding) => finding.requirement_id.startsWith("clause/");

/** Text a key anchor may be found in. Whole-page context is left out: it would match every item on the page. */
function searchable(finding) {
  const parts = [finding.observation, finding.gap];
  if (isClause(finding)) parts.push(finding.requirement);
  if (!finding.absence_review) {
    for (const quote of finding.document_evidence ?? []) if (quote.scope !== "page") parts.push(quote.text);
  }
  return normalizeArabic(parts.filter(Boolean).join(" \n "));
}

const toAsciiDigits = (text) => String(text ?? "")
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

/**
 * The numbered paragraphs a passage contains, e.g. "١٨- يتعين على البنك" -> 18.
 * The outsourcing rules are chunked by lettered section, so article_number holds
 * the section letter and the paragraph numbers exist only in the text.
 */
export function paragraphNumbers(text) {
  const found = new Set();
  for (const match of toAsciiDigits(text).matchAll(/(?:^|[\s#>|(*])(\d{1,2})\s*[-–]\s/g)) found.add(match[1]);
  return found;
}

function citesArticles(finding, articles, regulationId) {
  if (!articles.length) return null;
  return (finding.regulation_evidence ?? []).some((passage) =>
    (!regulationId || passage.regulation_id === regulationId)
    && [...paragraphNumbers(passage.text)].some((number) => articles.includes(number)));
}

/** Evaluator fallbacks and reviewer rejections: no deliberate judgement about the item. */
const FALLBACK = /^(CLAUSE_SOURCE_UNCONFIRMED|REGULATORY_SOURCE_UNAVAILABLE|ABSENCE_REVIEW_INCOMPLETE|SEMANTIC_VERIFICATION_FAILED|VERIFIER_REJECTED|MODEL_)/;

function candidates(item, findings) {
  const types = new Set(item.documents.map((document) => document.type ?? document));
  const anchors = item.anchors.map(normalizeArabic).filter(Boolean);
  return findings.filter((finding) => {
    if (!types.has(finding.document_type)) return false;
    // A requirement check's gap quotes several clauses as context. It flags a
    // met item only when its gap text is about it (Rahaf, 2026-12-22).
    const text = item.label === "MET" && !isClause(finding) && outcome(finding) === "gap"
      ? normalizeArabic(finding.gap ?? "") : searchable(finding);
    return anchors.some((anchor) => text.includes(anchor));
  });
}

function describe(finding, item, regulationId) {
  const pages = new Set((item.documents ?? []).filter((d) => d.type === finding.document_type).map((d) => d.page));
  return {
    finding_id: finding.finding_id,
    task_kind: isClause(finding) ? "statement_review" : "requirement_check",
    document_type: finding.document_type,
    status: finding.status,
    outcome: outcome(finding),
    reason_code: reasonCode(finding),
    verification: finding.verification?.status ?? null,
    failed_checks: (finding.verification?.checks ?? []).filter((c) => c.result === "failed").map((c) => c.check),
    page_ok: (finding.document_evidence ?? []).some((quote) => pages.has(quote.page)),
    cites_governing_article: citesArticles(finding, item.articles ?? [], regulationId),
  };
}

function verdict(label, findings) {
  const outcomes = findings.map(outcome);
  const has = (value) => outcomes.includes(value);
  if (!outcomes.length) return "not_found";
  switch (label) {
    case "GAP":
      return has("gap") ? "confirmed" : has("unresolved") ? "unresolved" : has("met") ? "missed_judged_met" : "missed_not_applicable";
    case "REVIEW_REQUIRED":
      // A technical fallback is not a flag an officer can act on.
      if (has("gap") || findings.some((f) => outcome(f) === "unresolved" && !FALLBACK.test(reasonCode(f) ?? ""))) return "surfaced";
      return has("unresolved") ? "fallback_only" : "missed";
    case "INSUFFICIENT_EVIDENCE":
      return has("gap") ? "asserted_as_gap" : has("unresolved") ? "kept_uncertain" : "uncertainty_lost";
    case "CONTEXT":
      return has("gap") ? "flagged_as_gap" : "ok";
    case "MET":
      return has("met") ? (has("gap") ? "met_but_also_flagged" : "met")
        : has("gap") ? "incorrectly_flagged" : has("unresolved") ? "unresolved" : "not_assessed";
    default:
      return "unknown_label";
  }
}

const count = (values) => values.reduce((totals, value) => {
  totals[value ?? "none"] = (totals[value ?? "none"] ?? 0) + 1;
  return totals;
}, {});

/** Score one export. Pure: same inputs, same report. */
export function score(run, key, adjudication = {}) {
  const findings = run.analysis?.findings ?? [];
  const byId = new Map(findings.map((finding) => [finding.finding_id, finding]));
  const links = adjudication.links ?? {};
  const unlinks = adjudication.unlinks ?? {};
  const regulationId = adjudication.outsourcing_regulation_id ?? null;

  const items = key.items.map((item) => {
    const auto = candidates(item, findings).map((finding) => finding.finding_id);
    const ids = [...new Set([...auto, ...(links[item.id] ?? [])])].filter((id) => !(unlinks[item.id] ?? []).includes(id));
    const matched = ids.map((id) => byId.get(id)).filter(Boolean);
    return {
      id: item.id,
      label: item.label,
      verdict: item.not_in_processed_text && !matched.length ? "not_in_processed_text" : verdict(item.label, matched),
      linked_by: { anchors: auto.length, adjudication: (links[item.id] ?? []).length },
      findings: matched.map((finding) => describe(finding, item, regulationId)),
    };
  });

  // Confirmed gaps, each counted once (key §6.1 and §6.3).
  const gaps = findings.filter((finding) => outcome(finding) === "gap");
  const linkedTo = new Map();
  for (const item of items) for (const f of item.findings) {
    if (!linkedTo.has(f.finding_id)) linkedTo.set(f.finding_id, []);
    linkedTo.get(f.finding_id).push(item.id);
  }
  const novel = adjudication.novel_gaps ?? {};
  // A review item (R) saved as a confirmed gap is over-asserted but not a false
  // positive either (key §6.4): counted apart and left out of precision.
  // One substantive gap counts once, however many findings raise it: the
  // first finding for a key gap is a true positive, the others duplicates.
  let novelTrue = 0, falsePositives = 0, duplicates = 0, reviewItemsAsGaps = 0;
  const covered = new Set();
  const pending = [];
  for (const gap of gaps) {
    const keyIds = linkedTo.get(gap.finding_id) ?? [];
    const gapIds = keyIds.filter((id) => id.startsWith("G"));
    if (gapIds.length) {
      if (gapIds.every((id) => covered.has(id))) duplicates += 1;
      gapIds.forEach((id) => covered.add(id));
    }
    else if (keyIds.some((id) => id.startsWith("R"))) reviewItemsAsGaps += 1;
    else if (novel[gap.finding_id] === "true_positive") novelTrue += 1;
    else if (novel[gap.finding_id] === "duplicate") duplicates += 1;
    else if (novel[gap.finding_id] === "false_positive" || keyIds.some((id) => /^[EM]/.test(id))) falsePositives += 1;
    else pending.push({ finding_id: gap.finding_id, document_type: gap.document_type, requirement_id: gap.requirement_id,
      matched_context_facts: contextMatches(key, gap) });
  }

  const truePositives = covered.size + novelTrue;
  const primary = items.filter((item) => item.label === "GAP");
  const confirmed = primary.filter((item) => item.verdict === "confirmed").length;
  const judged = truePositives + falsePositives;
  const unresolved = findings.filter((finding) => outcome(finding) === "unresolved");
  const rejected = findings.filter((finding) => finding.verification?.status === "rejected");

  return {
    request_id: run.request_id,
    analysis_version: run.analysis_version,
    analysis_status: run.analysis?.analysis_status ?? null,
    findings: findings.length,
    by_task_kind: {
      statement_review: count(findings.filter(isClause).map(outcome)),
      requirement_check: count(findings.filter((f) => !isClause(f)).map(outcome)),
    },
    gap_recall: { confirmed, of: primary.length, value: primary.length ? confirmed / primary.length : null },
    precision: {
      // true_positive counts distinct key gaps; the other counts are findings.
      confirmed_gaps: gaps.length, true_positive: truePositives, false_positive: falsePositives, duplicates,
      review_items_as_gaps: reviewItemsAsGaps,
      pending_adjudication: pending.length,
      // Over adjudicated gaps only; pending ones are not counted either way.
      value: judged ? truePositives / judged : null,
    },
    review_required: verdicts(items, "REVIEW_REQUIRED"),
    insufficient_evidence: verdicts(items, "INSUFFICIENT_EVIDENCE"),
    positive_controls: verdicts(items, "MET"),
    context: verdicts(items, "CONTEXT"),
    unresolved_rate: findings.length ? unresolved.length / findings.length : null,
    unresolved_reasons: count(unresolved.map(reasonCode)),
    clause_source_unconfirmed: unresolved.filter((f) => reasonCode(f) === "CLAUSE_SOURCE_UNCONFIRMED").length,
    // Statements the evaluator called unconfirmed although they are on the page word for word (target 0)
    unconfirmed_but_verbatim: verbatimUnconfirmed(run, unresolved),
    verifier: {
      rejected: rejected.length,
      rejection_rate: findings.length ? rejected.length / findings.length : null,
      by_reason: count(rejected.map((f) => f.verification.reason_code)),
      failed_checks: count(rejected.flatMap((f) => (f.verification.checks ?? [])
        .filter((c) => c.result === "failed").map((c) => c.check))),
    },
    trace_saved: Boolean(run.analysis?.assessment_context?.trace),
    items,
    gaps_pending_adjudication: pending,
  };
}

function verbatimUnconfirmed(run, unresolved) {
  if (!run.documents) return null;
  const text = Object.fromEntries(Object.entries(run.documents).map(([type, document]) =>
    [type, normalizeArabic((document.pages ?? []).map((page) => page.content).join(" "))]));
  return unresolved.filter((f) => reasonCode(f) === "CLAUSE_SOURCE_UNCONFIRMED"
    && text[f.document_type]?.includes(normalizeArabic(f.requirement))).length;
}

function verdicts(items, label) {
  const selected = items.filter((item) => item.label === label);
  return { totals: count(selected.map((item) => item.verdict)),
    items: Object.fromEntries(selected.map((item) => [item.id, item.verdict])) };
}

function contextMatches(key, finding) {
  return (key.context_facts ?? []).filter((fact) => candidates({ ...fact, documents: fact.documents }, [finding]).length)
    .map((fact) => fact.id);
}

/** The run's totals line from llm.log, if it was logged on this machine. */
export function runTotals(logText, requestId, version) {
  const line = logText.split(/\r?\n/).reverse().find((entry) =>
    entry.includes("Assessment run total") && entry.includes(`| Request ${requestId} |`) && entry.includes(`| Version ${version} |`));
  if (!line) return null;
  const number = (label) => Number(new RegExp(`${label} (\\d+)`).exec(line)?.[1] ?? NaN);
  return { model_calls: number("Model calls"), input_tokens: number("Input tokens"),
    output_tokens: number("Output tokens"), retries: number("Retries"),
    wall_ms: Number(/\| (\d+) ms\s*$/.exec(line)?.[1] ?? NaN) };
}

function argument(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runPath = argument("run");
  const keyPath = argument("key");
  if (!runPath || !keyPath) {
    console.error("Usage: node score.mjs --run <export.json> --key <answer_key.json> [--adjudication <file>] [--log <llm.log>]");
    process.exit(2);
  }
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  const run = read(runPath);
  const report = score(run, read(keyPath), argument("adjudication") ? read(argument("adjudication")) : {});
  const logPath = argument("log");
  report.run_totals = logPath ? runTotals(readFileSync(logPath, "utf8"), run.request_id, run.analysis_version) : null;

  const out = runPath.replace(/\.json$/, ".score.json");
  writeFileSync(out, JSON.stringify(report, null, 1), "utf8");
  const pct = (value) => value === null ? "n/a" : `${(value * 100).toFixed(0)}%`;
  console.log(`${report.request_id} v${report.analysis_version} (${report.analysis_status}): ${report.findings} findings`);
  console.log(`Gap recall: ${report.gap_recall.confirmed}/${report.gap_recall.of}`);
  console.log(`Precision (adjudicated): ${pct(report.precision.value)} | distinct key gaps ${report.precision.true_positive}, false positives ${report.precision.false_positive}, duplicate findings ${report.precision.duplicates} | pending ${report.precision.pending_adjudication}`);
  console.log(`Review required: ${JSON.stringify(report.review_required.items)}`);
  console.log(`Insufficient evidence: ${JSON.stringify(report.insufficient_evidence.items)}`);
  console.log(`Positive controls: ${JSON.stringify(report.positive_controls.totals)}`);
  console.log(`Unresolved: ${pct(report.unresolved_rate)} | CLAUSE_SOURCE_UNCONFIRMED ${report.clause_source_unconfirmed}`);
  console.log(`Verifier rejections: ${report.verifier.rejected} ${JSON.stringify(report.verifier.failed_checks)}`);
  console.log(`Wrote ${out}`);
}
