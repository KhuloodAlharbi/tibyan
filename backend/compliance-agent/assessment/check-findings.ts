import "server-only";

import type { DocumentText } from "../../assistant/documents";
import { isClauseReview } from "../clause-review";
import { type Finding, FindingSchema, needsSeverityReview } from "../schemas";
import type { AssessmentTask } from "./planner";

function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim();
}

function validBox(
  box: [number, number, number, number],
): boolean {
  const [x1, y1, x2, y2] = box;

  return (
    box.every(Number.isFinite) &&
    x1 >= 0 &&
    y1 >= 0 &&
    x2 <= 1 &&
    y2 <= 1 &&
    x1 < x2 &&
    y1 < y2
  );
}

/**
 * What is wrong with these findings, checked against the tasks that produced
 * them. Every task in `tasks` must have exactly one finding.
 */
export function findingErrors(
  findings: Finding[],
  tasks: AssessmentTask[],
  documents: DocumentText[],
  requestId: string,
): string[] {
  const errors: string[] = [];
  const expectedTasks = new Map<string, AssessmentTask>(tasks.map((task) => [`F-${task.task_id}`, task] as const));
  if (findings.length !== expectedTasks.size) errors.push("FINDINGS_COUNT_MISMATCH");

    const seenIds = new Set<string>();

    for (const rawFinding of findings) {
      const parsed =
        FindingSchema.safeParse(rawFinding);

      if (!parsed.success) {
        errors.push("INVALID_FINDING_SCHEMA");
        continue;
      }

      const finding = parsed.data;

      const id = finding.finding_id;

      if (seenIds.has(id)) {
        errors.push(`DUPLICATE_FINDING:${id}`);
        continue;
      }

      seenIds.add(id);

      const task = expectedTasks.get(id);

      if (!task) {
        errors.push(`UNKNOWN_FINDING:${id}`);
        continue;
      }

      if (
        finding.requirement_id !==
          task.requirement.requirement_id ||

        finding.requirement !==
          task.requirement.text ||

        finding.document_type !==
          task.document_type
      ) {
        errors.push(`TASK_MISMATCH:${id}`);
        continue;
      }

      const document =
        documents.find(
          (item) =>
            item.ref ===
            `${requestId}/${finding.document_type}`,
        );

      // Absence may only be claimed when every original extracted page was
      // preserved for independent review. A subset of quotes cannot prove it.
      if (finding.absence_review && finding.status !== "insufficient_evidence") {
        if ((finding.status !== "non_compliant" && finding.status !== "partially_compliant") || finding.gap_type !== "missing_provision"
          || finding.grounding !== "supported" || task.requirement.document_types.length !== 1
          || task.requirement.document_types[0] !== finding.document_type
          || !document || document.problem || document.cut || !document.pages.length
          || finding.document_evidence.length !== document.pages.length
          || !document.pages.every((page, index) => page.page === index + 1 && page.text.trim()
            && finding.document_evidence.some((item) => item.page === page.page && item.scope === "page"
              && normalize(item.text) === normalize(page.text)))) {
          errors.push(`INVALID_ABSENCE_REVIEW:${id}`);
        }
      }

      // Validate document citations.
      for (const evidence of finding.document_evidence) {
        if (
          !document ||

          evidence.document_ref !== document.ref ||

          evidence.document_type !==
            finding.document_type
        ) {
          errors.push(
            `INVALID_DOCUMENT_REFERENCE:${id}`,
          );
          continue;
        }

        const page = document.pages.find(
          (item) => item.page === evidence.page,
        );

        const quote = normalize(evidence.text);

        if (
          !page ||
          !quote ||
          !normalize(page.text).includes(quote)
        ) {
          errors.push(
            `INVALID_DOCUMENT_QUOTE:${id}`,
          );
          continue;
        }

        for (const box of evidence.boxes) {
          const originalBox = (page.blocks ?? [])
            .some(
              (block) =>
                block.box.every(
                  (value, index) =>
                    Math.abs(
                      value - box[index],
                    ) < 0.000001,
                ) &&
                normalize(block.text).includes(quote),
            );

          if (!validBox(box) || !originalBox) {
            errors.push(
              `INVALID_HIGHLIGHT_BOX:${id}`,
            );
          }
        }
      }

      // Validate regulatory citations.
      for (const evidence of finding.regulation_evidence) {
        const original =
          task.regulation_evidence.find(
            (item) =>
              item.chunk_id === evidence.chunk_id,
          );

        if (
          !original ||

          original.regulation_id !==
            evidence.regulation_id ||

          normalize(original.chunk_text) !==
            normalize(evidence.text) ||

          original.article_label !==
            evidence.article_label ||

          original.page_start !==
            evidence.page_start ||

          original.page_end !==
            evidence.page_end ||

          original.official_source_url !==
            evidence.official_source_url ||

          (
            original.regulation_title_ar ??
            original.regulation_id
          ) !== evidence.regulation_title
        ) {
          errors.push(
            `INVALID_REGULATORY_CITATION:${id}`,
          );
        }
      }

      // Validate assessment consistency.
      const hasGap =
        finding.status === "non_compliant" ||
        finding.status === "partially_compliant";

      if (hasGap) {
        if (
          !finding.gap?.trim() ||
          (!finding.severity && !needsSeverityReview(finding))
        ) {
          errors.push(`INVALID_GAP:${id}`);
        }
      } else {
        if (
          finding.gap !== null ||
          finding.severity !== null
        ) {
          errors.push(
            `UNEXPECTED_GAP_OR_SEVERITY:${id}`,
          );
        }
      }

      // Only a clause review may say that no article governs it, and then it
      // concludes nothing about a regulation.
      if (finding.no_applicable_rule) {
        if (!isClauseReview(task.requirement.requirement_id) || finding.status !== "not_applicable"
          || finding.regulation_evidence.length > 0 || finding.document_evidence.length === 0) {
          errors.push(`INVALID_NO_RULE_FINDING:${id}`);
        }
      } else if (
        finding.status !== "insufficient_evidence"
      ) {
        const hasSource =
          finding.regulation_evidence.some(
            (item) =>
              task.requirement.source_chunk_ids
                .includes(item.chunk_id),
          );

        if (
          finding.document_evidence.length === 0 ||
          finding.regulation_evidence.length === 0 ||
          !hasSource
        ) {
          errors.push(
            `UNSUPPORTED_FINDING:${id}`,
          );
        }
      }
    }

    // Ensure no planned task was skipped.
    for (const id of expectedTasks.keys()) {
      if (!seenIds.has(id)) {
        errors.push(`MISSING_FINDING:${id}`);
      }
    }

  return errors;
}
