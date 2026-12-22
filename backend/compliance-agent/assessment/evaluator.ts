import "server-only";

import type { DocumentText } from "../../assistant/documents";
import { logEvent } from "../../logs";
import { isClauseReview } from "../clause-review";
import { agentConfig } from "../config";
import { runFields } from "../metrics";
import {
  type Finding,
  FindingSchema,
  withoutIds,
} from "../schemas";
import { TechnicalFailure, validatedReply } from "./model-call";
import { type AssessmentTask, toRegulationEvidence } from "./planner";
import {
  ASSESSMENT_BATCH_SCHEMA,
  ASSESSMENT_OUTPUT_SCHEMA,
  AssessmentDraftSchema,
  assessmentSystemPrompt,
  BATCH_ITEMS,
  CLAUSE_REVIEW_RULES,
} from "./prompts";

interface DocumentCandidate {
  id: string;
  page: number;
  text: string;
  boxes: [number, number, number, number][];
  scope: "clause" | "page";
}

const MAX_DOCUMENT_CHARS = 60_000;

const MAX_REGULATION_CHARS = 40_000;

function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim();
}

function buildCandidates(
  task: AssessmentTask,
  document: DocumentText,
): DocumentCandidate[] {
  const candidates: DocumentCandidate[] = [];

  const seen = new Set<string>();

  function add(
    page: number,
    text: string,
    boxes: DocumentCandidate["boxes"],
    scope: DocumentCandidate["scope"],
  ) {
    if (!text.trim()) return;

    const key = `${page}:${normalize(text)}`;

    if (seen.has(key)) return;

    seen.add(key);

    candidates.push({
      id: `D-${candidates.length + 1}`,
      page,
      text,
      boxes,
      scope,
    });
  }

  // An extracted statement is semantic, not necessarily an original quote.
  // Use original pages as evidence and exact excerpts only for highlighting.
  const clauseReview = isClauseReview(task.requirement.requirement_id);
  for (const clause of task.clauses) {
    const references = clause.page_numbers?.length ? clause.page_numbers : [clause.page_number];
    const pages = references.map((number) => document.pages.find((item) => item.page === number));
    if (clauseReview && pages.some((page) => !page?.text.trim())) return [];
    for (const page of pages) {
      if (!page?.text.trim()) continue;
      const quote = normalize(clause.text);
      if (quote && normalize(page.text).includes(quote)) {
        const boxes = (page.blocks ?? [])
          .filter((block) => normalize(block.text).includes(quote))
          .map((block) => block.box);
        add(page.page, clause.text, boxes, "clause");
      }
      if (clauseReview) add(page.page, page.text, [], "page");
    }
  }

  if (clauseReview) return candidates;
  // Also inspect the original extracted pages.
  // Clause extraction alone may miss relevant evidence.
  for (const page of document.pages) {
    add(page.page, page.text, [], "page");
  }

  return candidates;
}

function fallbackFinding(
  task: AssessmentTask,
  language: "ar" | "en",
  reason: string,
): Finding {
  return FindingSchema.parse({
    finding_id: `F-${task.task_id}`,

    requirement_id:
      task.requirement.requirement_id,

    requirement: task.requirement.text,

    document_type: task.document_type,

    status: "insufficient_evidence",

    severity: null,

    observation:
      language === "ar"
        ? `تعذر الوصول إلى تقييم موثوق لهذا المتطلب (${reason}).`
        : `A reliable assessment could not be established (${reason}).`,

    gap: null,

    document_evidence: [],

    regulation_evidence:
      task.source_evidence.map((item) => ({
        chunk_id: item.chunk_id,

        regulation_id: item.regulation_id,

        regulation_title:
          item.regulation_title_ar ??
          item.regulation_id,

        article_label: item.article_label,

        article_number: item.article_number,

        page_start: item.page_start,

        page_end: item.page_end,

        official_source_url:
          item.official_source_url,

        text: item.chunk_text,
      })),
  });
}

/**
 * A clause review whose statement no retrieved article governs. Code sets
 * everything but the observation: no gap, no severity, no regulation cited.
 */
function noRuleFinding(
  task: AssessmentTask,
  document: DocumentText,
  evidence: DocumentCandidate[],
  observation: string,
): Finding {
  return FindingSchema.parse({
    finding_id: `F-${task.task_id}`,
    requirement_id: task.requirement.requirement_id,
    requirement: task.requirement.text,
    document_type: task.document_type,
    status: "not_applicable",
    severity: null,
    observation,
    gap: null,
    no_applicable_rule: true,
    document_evidence: evidence.map((item) => ({
      document_type: task.document_type,
      document_ref: document.ref!,
      page: item.page,
      text: item.text,
      boxes: item.boxes,
      scope: item.scope,
    })),
    regulation_evidence: [],
  });
}

/** A check whose input is complete, with the document text it may cite. */
export interface Prepared {
  task: AssessmentTask;
  document: DocumentText;
  candidates: DocumentCandidate[];
}

const documentContext = (candidates: Pick<DocumentCandidate, "id" | "page" | "text">[]) =>
  JSON.stringify(candidates.map(({ id, page, text }) => ({ id, page, text })));

const regulationContext = (passages: AssessmentTask["regulation_evidence"]) =>
  JSON.stringify(passages.map((item) => ({
    chunk_id: item.chunk_id,
    regulation_id: item.regulation_id,
    article: item.article_label,
    text: item.chunk_text,
  })));

/** Only a direct requirement scoped to this document can be assessed by
 * absence. Complete extracted text is not proof of a visual signature. */
function canReviewAbsence({ task, document, candidates }: Prepared): boolean {
  return !isClauseReview(task.requirement.requirement_id)
    && task.requirement.document_types?.length === 1
    && task.requirement.document_types[0] === task.document_type
    && !document.problem && !document.cut && document.pages.length > 0
    && document.pages.every((page, index) => page.page === index + 1 && page.text.trim()
      && candidates.some((item) => item.page === page.page && normalize(item.text) === normalize(page.text)));
}

/** The check's input, or the finding that says why it cannot be assessed. */
export function prepareTask(
  task: AssessmentTask,
  document: DocumentText | undefined,
  language: "ar" | "en",
): Prepared | Finding {
  if (
    !document ||
    document.problem ||
    document.cut ||
    !document.ref
  ) {
    return fallbackFinding(
      task,
      language,
      "DOCUMENT_UNAVAILABLE",
    );
  }

  const blockingIssues = [
    "DOCUMENT_RETRIEVAL_NOT_FOUND",
    "REQUIREMENT_MAPPING_MISMATCH",
    "INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE",
  ];

  if (
    task.issues.some((issue) =>
      blockingIssues.includes(issue),
    )
  ) {
    return fallbackFinding(
      task,
      language,
      "INCOMPLETE_ASSESSMENT_INPUT",
    );
  }

  // A clause review whose searches all succeeded and found no passage: no
  // rule was found for it, which is not a lack of evidence in the document.
  if (
    isClauseReview(task.requirement.requirement_id) &&
    task.regulation_evidence.length === 0 &&
    task.issues.length === 0
  ) {
    const candidates = buildCandidates(task, document);
    const own = candidates.filter((item) => item.scope === "clause");
    if (candidates.length > 0) {
      return noRuleFinding(
        task,
        document,
        own.length ? own : candidates,
        language === "ar"
          ? "لم يُعثر على نص تنظيمي يحكم هذه المعلومة."
          : "No regulatory passage was found that governs this statement.",
      );
    }
  }

  const sourceIds =
    task.requirement.source_chunk_ids;

  if (
    sourceIds.length === 0 ||
    sourceIds.some(
      (id) =>
        !task.source_evidence.some(
          (item) => item.chunk_id === id,
        ),
    )
  ) {
    return fallbackFinding(
      task,
      language,
      "REGULATORY_SOURCE_UNAVAILABLE",
    );
  }

  const candidates = buildCandidates(
    task,
    document,
  );

  if (candidates.length === 0) {
    return fallbackFinding(
      task,
      language,
      "NO_DOCUMENT_EVIDENCE",
    );
  }

  // Do not silently truncate evidence.
  if (
    documentContext(candidates).length > MAX_DOCUMENT_CHARS ||
    regulationContext(task.regulation_evidence).length > MAX_REGULATION_CHARS
  ) {
    return fallbackFinding(
      task,
      language,
      "CONTEXT_LIMIT_EXCEEDED",
    );
  }

  return { task, document, candidates };
}

/**
 * The other required documents a requirement is also checked against, each in
 * its own task. Their part of the requirement is not this document's gap.
 */
const otherDocumentTypes = (task: AssessmentTask) =>
  agentConfig.requiredDocuments.filter((type) =>
    type !== task.document_type && (task.requirement.document_types ?? []).includes(type));

/** What the model is told about one check. */
const describeTask = (task: AssessmentTask) => ({
  requirement_id: task.requirement.requirement_id,
  requirement: task.requirement.text,
  source_text: task.requirement.source_text,
  source_chunk_ids: task.requirement.source_chunk_ids,
  document_type: task.document_type,
  other_document_types: otherDocumentTypes(task),
  retrieval_issues: task.issues,
});

const systemPrompt = (task: AssessmentTask, language: "ar" | "en") =>
  assessmentSystemPrompt(language)
  + (isClauseReview(task.requirement.requirement_id) ? CLAUSE_REVIEW_RULES : "");

export async function evaluateTask(
  task: AssessmentTask,
  document: DocumentText | undefined,
  language: "ar" | "en",
  signal?: AbortSignal,
): Promise<Finding> {
  const prepared = prepareTask(task, document, language);
  return "finding_id" in prepared ? prepared : evaluatePrepared(prepared, language, signal);
}

/** One check in a request of its own. */
export async function evaluatePrepared(
  prepared: Prepared,
  language: "ar" | "en",
  signal?: AbortSignal,
): Promise<Finding> {
  const { task, candidates } = prepared;
  const messages = [
    {
      role: "system" as const,
      content: systemPrompt(task, language),
    },
    {
      role: "user" as const,
      content: `
ASSESSMENT TASK:
${JSON.stringify({ ...describeTask(task), complete_document_text: canReviewAbsence(prepared) })}

REGULATORY EVIDENCE:
${regulationContext(task.regulation_evidence)}

DOCUMENT EVIDENCE:
${documentContext(candidates)}
      `.trim(),
    },
  ];

  // Throws TechnicalFailure: a provider problem or an unusable reply is not
  // evidence about the document.
  return validatedReply(
    messages,
    ASSESSMENT_OUTPUT_SCHEMA,
    1500,
    agentConfig.llm.temperature,
    (reply) => toFinding(prepared, reply, language),
    signal,
  );
}

/** Checks one reply against its task. Throws if it cannot be used. */
function toFinding(
  { task, document, candidates }: Prepared,
  reply: unknown,
  language: "ar" | "en",
): Finding {
  const sourceIds = task.requirement.source_chunk_ids;
  const draft =
    AssessmentDraftSchema.parse(reply);

  // Statement grounding tests document support, not regulatory extraction.
  if (isClauseReview(task.requirement.requirement_id) && draft.grounding !== "supported") {
    return fallbackFinding(task, language, "CLAUSE_SOURCE_UNCONFIRMED");
  }
  const grounding = isClauseReview(task.requirement.requirement_id)
    ? undefined
    : draft.grounding;

  // Whatever else the reply says, an unconfirmed requirement is not
  // held against the document.
  if (grounding && grounding !== "supported") {
    return FindingSchema.parse({
      finding_id: `F-${task.task_id}`,
      requirement_id: task.requirement.requirement_id,
      requirement: task.requirement.text,
      document_type: task.document_type,
      status: "insufficient_evidence",
      severity: null,
      observation: withoutIds(draft.observation),
      gap: null,
      document_evidence: [],
      regulation_evidence: task.source_evidence.map(toRegulationEvidence),
      grounding,
    });
  }

  const documentIds = [
    ...new Set(
      draft.document_evidence_ids,
    ),
  ];

  const regulationIds = [
    ...new Set(
      draft.regulation_chunk_ids,
    ),
  ];

  // Reject fabricated evidence IDs.
  if (
    documentIds.some(
      (id) =>
        !candidates.some(
          (item) => item.id === id,
        ),
    ) ||
    regulationIds.some(
      (id) =>
        !task.regulation_evidence.some(
          (item) => item.chunk_id === id,
        ),
    )
  ) {
    throw new Error("INVALID_EVIDENCE_IDS");
  }

  // The model only says that no article governs the statement; code decides
  // what follows. Ignored on requirement checks, which always have a rule.
  if (isClauseReview(task.requirement.requirement_id) && draft.applicable_rule === false) {
    const cited = candidates.filter((item) => documentIds.includes(item.id));
    // The statement must still be shown to be in the document.
    if (cited.length === 0) throw new Error("NO_RULE_WITHOUT_DOCUMENT_EVIDENCE");
    return noRuleFinding(task, document, cited, withoutIds(draft.observation));
  }

  const substantive =
    draft.status !==
    "insufficient_evidence";
  const absence = (draft.status === "non_compliant" || draft.status === "partially_compliant") && draft.gap_type === "missing_provision"
    && documentIds.length === 0;
  if (absence && !canReviewAbsence({ task, document, candidates })) {
    return fallbackFinding(task, language, "ABSENCE_REVIEW_INCOMPLETE");
  }

  // One code per missing side, so the log says which one the reply left out.
  if (substantive && !absence && documentIds.length === 0) {
    throw new Error("MISSING_DOCUMENT_EVIDENCE");
  }
  if (substantive && regulationIds.length === 0) {
    throw new Error("MISSING_REGULATION_EVIDENCE");
  }

  // The passage the requirement was extracted from is known here, so a
  // verdict that cites other passages gets it added rather than rejected.
  if (
    substantive &&
    !sourceIds.some(
      (id) => regulationIds.includes(id),
    )
  ) {
    regulationIds.push(...sourceIds);
  }

  const hasGap =
    draft.status === "non_compliant" ||
    draft.status === "partially_compliant";

  if (hasGap && isClauseReview(task.requirement.requirement_id) &&
      !task.regulation_evidence.some((hit) => regulationIds.includes(hit.chunk_id) && (hit.article_label?.trim() || hit.article_number?.trim()))) {
    return fallbackFinding(task, language, "REGULATORY_SOURCE_UNAVAILABLE");
  }

  if (
    hasGap &&
    (!draft.gap?.trim() || !draft.severity)
  ) {
    throw new Error("INCOMPLETE_GAP");
  }

  // Keep every exact extracted page as internal context for an independent
  // absence verification, never a fabricated quote of the missing provision.
  const documentEvidence = absence ? document.pages.map((page) => ({
    document_type: task.document_type, document_ref: document.ref!, page: page.page,
    text: page.text, boxes: [], scope: "page" as const,
  })) : candidates
    .filter(
      (item) => documentIds.includes(item.id),
    )
    .map((item) => ({
      document_type: task.document_type,

      document_ref: document.ref!,

      page: item.page,

      text: item.text,

      boxes: item.boxes,

      scope: item.scope,
    }));

  const regulationEvidence =
    task.regulation_evidence
      .filter(
        (item) =>
          regulationIds.includes(
            item.chunk_id,
          ),
      )
      .map(toRegulationEvidence);

  return FindingSchema.parse({
    finding_id: `F-${task.task_id}`,

    requirement_id:
      task.requirement.requirement_id,

    requirement: task.requirement.text,

    document_type: task.document_type,

    status: draft.status,

    severity: hasGap
      ? draft.severity
      : null,

    observation: withoutIds(draft.observation),

    gap: hasGap
      ? draft.gap && withoutIds(draft.gap)
      : null,

    ...(hasGap && draft.gap_type ? { gap_type: draft.gap_type } : {}),
    ...(absence ? { absence_review: true as const } : {}),

    document_evidence: documentEvidence,

    regulation_evidence: regulationEvidence,

    grounding,
  });
}

/** The result of each check a shared request answered, or its failure. */
export type BatchOutcome<T> = Map<string, T | { failure: string }>;

/** What a shared request that failed as a whole means for each of its checks. */
export function sharedFailure(ids: string[], error: unknown): Map<string, { failure: string }> {
  if (!(error instanceof TechnicalFailure)) throw error;
  // Too much for one request says nothing about a smaller one, so each check is
  // asked about alone. An outage or a refused key would only fail once more each.
  const alone = ["MODEL_TIMEOUT", "MODEL_CONTEXT_EXCEEDED", "MODEL_INVALID_OUTPUT"].includes(error.code);
  return new Map(alone ? [] : ids.map((id) => [id, { failure: error.code }]));
}

/** The answers that name exactly one known item. The others count as missing. */
export function itemsById(reply: Record<string, unknown>, keys: string[]) {
  if (!Array.isArray(reply.items)) throw new Error("INVALID_BATCH");
  const items = new Map<string, Record<string, unknown>>();
  const repeated = new Set<string>();
  for (const item of reply.items as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const { item_id: id, ...rest } = item as Record<string, unknown>;
    if (typeof id !== "string" || !keys.includes(id)) continue;
    if (items.has(id)) repeated.add(id);
    items.set(id, rest);
  }
  for (const id of repeated) items.delete(id);
  return items;
}

export function logBatch(step: string, items: number, answered: number) {
  void logEvent("llm", "assessment.batch", { ...runFields(), step, items, dropped: items - answered });
}

/**
 * Several checks of one document in one request. A check whose answer is
 * missing, repeated or unusable is left out, to be asked about alone.
 */
export async function evaluateBatch(
  batch: Prepared[],
  language: "ar" | "en",
  signal?: AbortSignal,
): Promise<BatchOutcome<Finding>> {
  const { task: first, document } = batch[0];
  // One list of excerpts for the whole request. An excerpt's own id differs
  // from check to check, so each check keeps its own translation.
  const shared = new Map<string, { id: string; page: number; text: string }>();
  const own = batch.map(({ candidates }) => new Map(candidates.map((item) => {
    const key = `${item.page}:${normalize(item.text)}`;
    const known = shared.get(key) ?? { id: `D-${shared.size + 1}`, page: item.page, text: item.text };
    shared.set(key, known);
    return [known.id, item.id] as const;
  })));
  const passages = new Map(batch.flatMap(({ task }) =>
    task.regulation_evidence.map((item) => [item.chunk_id, item] as const)));
  const keys = batch.map((_, index) => `T${index + 1}`);
  const tasks = batch.map((prepared, index) => ({
    ...describeTask(prepared.task),
    item_id: keys[index],
    complete_document_text: canReviewAbsence(prepared),
    document_evidence_ids: [...own[index].keys()],
    regulation_chunk_ids: prepared.task.regulation_evidence.map((item) => item.chunk_id),
  }));

  let items: Map<string, Record<string, unknown>>;
  try {
    items = await validatedReply(
      [
        { role: "system", content: systemPrompt(first, language) + BATCH_ITEMS },
        {
          role: "user",
          // The document first: requests about it then start the same way.
          content: `
DOCUMENT EVIDENCE (${document.ref}):
${documentContext([...shared.values()])}

REGULATORY EVIDENCE:
${regulationContext([...passages.values()])}

ASSESSMENT TASKS:
${JSON.stringify(tasks)}
          `.trim(),
        },
      ],
      ASSESSMENT_BATCH_SCHEMA,
      1500 * batch.length,
      agentConfig.llm.temperature,
      (reply) => itemsById(reply, keys),
      signal,
      agentConfig.llm.timeoutMs + 30_000 * (batch.length - 1),
      // The checks are asked about one by one instead of repeating the request.
      { unusable: 1 },
    );
  } catch (error) {
    signal?.throwIfAborted();
    return sharedFailure(batch.map(({ task }) => task.task_id), error);
  }

  const findings: BatchOutcome<Finding> = new Map();
  batch.forEach((prepared, index) => {
    const item = items.get(keys[index]);
    if (!item) return;
    const cited = Array.isArray(item.document_evidence_ids) ? item.document_evidence_ids : [];
    try {
      findings.set(prepared.task.task_id, toFinding(prepared, {
        ...item,
        // An excerpt listed only for another check stays unknown, and is rejected.
        document_evidence_ids: cited.map((id) => own[index].get(id) ?? "UNKNOWN"),
      }, language));
    } catch {
      // Asked about alone, with the usual attempts.
    }
  });
  logBatch("evaluation", batch.length, findings.size);
  return findings;
}
