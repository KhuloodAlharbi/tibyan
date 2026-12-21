import "server-only";

import { z } from "zod";

import {
  discardResponseFile,
  matchesComplianceFile,
  writeComplianceFile,
} from "../azure/storage";
import type { query } from "../db";
import { validateReviewedRecommendations } from "./nodes/recommendations";
import { renderReportPdf } from "./pdf";
import type { RemediationPlan } from "./report-template";
import { type Analysis, analysisFolder, completedAnalysis, contentIdentity } from "./repository";
import { AssessmentContextSchema, ComplianceReportSchema, RecommendationSchema } from "./schemas";

export const submissionSchema = z.object({
  responseId: z.uuid(),
  analysisId: z.uuid(),
  reviewedPlan: z
    .object({
      summary: z.string().trim().min(1),
      recommendations: z.array(RecommendationSchema),
    })
    .optional(),
  attachment: z
    .object({
      extension: z.enum(["pdf", "png", "jpg"]),
      bytes: z.instanceof(Buffer),
    })
    .optional(),
});

export type ComplianceSubmission = z.input<typeof submissionSchema>;

/** From the saved analysis, so no report has to exist first. */
function planPdf(row: Analysis, plan: RemediationPlan) {
  const context = row.assessment_context
    ? AssessmentContextSchema.parse(row.assessment_context)
    : null;
  const report = ComplianceReportSchema.parse({
    schema_version: "1.0",
    report_id: row.analysis_id,
    request_id: row.request_id,
    generated_at: new Date(row.generated_at!).toISOString(),
    language: row.language,
    review_status: "pending_review",
    request: context?.request ?? null,
    statistics_summary: "",
    executive_summary: plan.summary,
    summary_source: "deterministic",
    summary_error: null,
    documents: context?.documents ?? [],
    findings: row.findings,
    recommendations: [],
    limitations: context?.limitations ?? [],
    coverage: context?.coverage,
  });
  return renderReportPdf(report, plan);
}

/** The officer's draft as a PDF to review. Nothing is stored. */
export async function draftPlanPdf(requestId: string, analysisId: string, input: unknown) {
  const reviewed = submissionSchema.shape.reviewedPlan.unwrap().parse(input);
  const row = await completedAnalysis(requestId, z.uuid().parse(analysisId));
  validateReviewedRecommendations(row.findings ?? [], reviewed.recommendations);
  return planPdf(row, { ...reviewed, status: "draft" });
}

export async function prepareResponseFiles(
  run: typeof query,
  requestId: string,
  input: ComplianceSubmission,
) {
  const row = await completedAnalysis(requestId, input.analysisId, run);
  const folder = analysisFolder(row);
  const prefix = `${folder}/responses/${input.responseId}`;
  const files: {
    path: string;
    bytes: Buffer;
    type: string;
    identity: string;
  }[] = [];
  let recommendationsPath: string | null = null;
  let commentsPath: string | null = null;
  if (input.reviewedPlan) {
    validateReviewedRecommendations(
      row.findings ?? [],
      input.reviewedPlan.recommendations,
    );
    const plan = { ...input.reviewedPlan, status: "approved" as const };
    const pdf = await planPdf(row, plan);
    recommendationsPath = prefix + "/recommendations.pdf";
    files.push({
      path: recommendationsPath,
      bytes: pdf,
      type: "application/pdf",
      identity: contentIdentity(JSON.stringify(plan)),
    });
  }
  if (input.attachment) {
    const { bytes, extension } = input.attachment;
    const types = {
      pdf: "application/pdf",
      jpg: "image/jpeg",
      png: "image/png",
    };
    commentsPath = prefix + "/comments." + extension;
    files.push({
      path: commentsPath,
      bytes,
      type: types[extension],
      identity: contentIdentity(bytes),
    });
  }
  async function upload() {
    const created: { path: string; etag: string }[] = [];
    try {
      for (const { path, bytes, type, identity } of files) {
        const etag = await writeComplianceFile(path, bytes, type, identity);
        if (etag) created.push({ path, etag });
      }
    } catch (error) {
      await Promise.all(
        created.map(({ path, etag }) => discardResponseFile(path, etag)),
      );
      throw error;
    }
  }
  return { commentsPath, recommendationsPath, upload };
}

/** A reused submission ID must refer to exactly the same reviewed files. */
export async function matchesSubmittedFiles(
  input: ComplianceSubmission,
  commentsPath: string | null,
  recommendationsPath: string | null,
) {
  if (
    Boolean(commentsPath) !== Boolean(input.attachment) ||
    Boolean(recommendationsPath) !== Boolean(input.reviewedPlan)
  )
    return false;
  if (
    input.attachment &&
    commentsPath &&
    (!commentsPath.endsWith("/comments." + input.attachment.extension) ||
      !(await matchesComplianceFile(
        commentsPath,
        contentIdentity(input.attachment.bytes),
      )))
  )
    return false;
  if (input.reviewedPlan && recommendationsPath) {
    const identity = contentIdentity(
      JSON.stringify({ ...input.reviewedPlan, status: "approved" }),
    );
    return matchesComplianceFile(recommendationsPath, identity);
  }
  return true;
}
