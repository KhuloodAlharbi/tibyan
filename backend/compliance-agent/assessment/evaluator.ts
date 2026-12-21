import "server-only";

import type { DocumentText } from "../../assistant/documents";
import { agentConfig } from "../config";
import {
  type Finding,
  FindingSchema,
  withoutIds,
} from "../schemas";
import { validatedReply } from "./model-call";
import type { AssessmentTask } from "./planner";
import {
  ASSESSMENT_OUTPUT_SCHEMA,
  AssessmentDraftSchema,
  assessmentSystemPrompt,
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

  // Include verified clauses returned by the RAG.
  for (const clause of task.clauses) {
    const page = document.pages.find(
      (item) => item.page === clause.page_number,
    );

    if (!page) continue;

    const quote = normalize(clause.text);

    if (
      !quote ||
      !normalize(page.text).includes(quote)
    ) {
      continue;
    }

    const boxes = (page.blocks ?? [])
      .filter(
        (block) =>
          normalize(block.text).includes(quote),
      )
      .map((block) => block.box);

    add(page.page, clause.text, boxes, "clause");
  }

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

export async function evaluateTask(
  task: AssessmentTask,
  document: DocumentText | undefined,
  language: "ar" | "en",
  signal?: AbortSignal,
): Promise<Finding> {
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

  const documentContext = JSON.stringify(
    candidates.map((item) => ({
      id: item.id,
      page: item.page,
      text: item.text,
    })),
  );

  const regulationContext = JSON.stringify(
    task.regulation_evidence.map((item) => ({
      chunk_id: item.chunk_id,
      regulation_id: item.regulation_id,
      article: item.article_label,
      text: item.chunk_text,
    })),
  );

  // Do not silently truncate evidence.
  if (
    documentContext.length > MAX_DOCUMENT_CHARS ||
    regulationContext.length > MAX_REGULATION_CHARS
  ) {
    return fallbackFinding(
      task,
      language,
      "CONTEXT_LIMIT_EXCEEDED",
    );
  }

  const input = JSON.stringify({
    requirement_id:
      task.requirement.requirement_id,

    requirement: task.requirement.text,

    source_text:
      task.requirement.source_text,

    source_chunk_ids: sourceIds,

    document_type: task.document_type,

    retrieval_issues: task.issues,
  });

  const messages = [
    {
      role: "system" as const,
      content: assessmentSystemPrompt(language),
    },
    {
      role: "user" as const,
      content: `
ASSESSMENT TASK:
${input}

REGULATORY EVIDENCE:
${regulationContext}

DOCUMENT EVIDENCE:
${documentContext}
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
    (reply) => {
      const draft =
        AssessmentDraftSchema.parse(reply);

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

      const substantive =
        draft.status !==
        "insufficient_evidence";

      if (
        substantive &&
        (
          documentIds.length === 0 ||
          regulationIds.length === 0
        )
      ) {
        throw new Error("MISSING_EVIDENCE");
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

      if (
        hasGap &&
        (!draft.gap?.trim() || !draft.severity)
      ) {
        throw new Error("INCOMPLETE_GAP");
      }

      const documentEvidence = candidates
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
          .map((item) => ({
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
          }));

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

        document_evidence: documentEvidence,

        regulation_evidence: regulationEvidence,
      });
    },
    signal,
  );
}
