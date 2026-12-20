import "server-only";

import { buildAssessmentPlan } from "../assessment/planner";

import { FindingSchema } from "../schemas";

import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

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

export async function validateFindings(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  if (!state.evidence) {
    return {
      status: "failed",
      errors: ["VALIDATION_EVIDENCE_MISSING"],
    };
  }

  try {
    const plan = buildAssessmentPlan(
      state.evidence,
    );

    const errors: string[] = [];

    const expectedTasks = new Map(
      plan.tasks.map((task) => [
        `F-${task.task_id}`,
        task,
      ]),
    );

    const seenIds = new Set<string>();

    if (
      state.findings.length !== plan.total_tasks ||
      plan.total_tasks === 0
    ) {
      errors.push("FINDINGS_COUNT_MISMATCH");
    }

    for (const rawFinding of state.findings) {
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
        state.document_contents.find(
          (item) =>
            item.ref ===
            `${state.input.request_id}/${finding.document_type}`,
        );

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
          !finding.severity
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

      if (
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

    if (errors.length > 0) {
      return {
        status: "failed",

        errors: [...new Set(errors)],
      };
    }

    return {
      status: "generating_recommendations",
    };
  } catch {
    return {
      status: "failed",
      errors: ["FINDINGS_VALIDATION_FAILED"],
    };
  }
}