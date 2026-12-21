import "server-only";
import { z } from "zod";
import {
  discardResponseFile,
  matchesComplianceFile,
  readComplianceFile,
  writeComplianceFile,
} from "../azure/storage";
import type { query } from "../db";
import { validateReviewedRecommendations } from "./nodes/recommendations";
import { renderReportPdf } from "./pdf";
import { analysisFolder, contentIdentity, getAnalysis } from "./repository";
import { ComplianceReportSchema, RecommendationSchema } from "./schemas";

export const submissionSchema = z.object({
  responseId: z.uuid(),
  analysisId: z.uuid(),
  reviewedPlan: z
    .object({
      summary: z.string().trim().min(1),
      recommendations: z.array(RecommendationSchema).min(1),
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

export async function prepareResponseFiles(
  run: typeof query,
  requestId: string,
  input: ComplianceSubmission,
) {
  const row = await getAnalysis(requestId, input.analysisId, run);
  if (row.analysis_status !== "completed")
    throw new Error("ANALYSIS_NOT_COMPLETE");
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
    const report = ComplianceReportSchema.parse(
      JSON.parse(
        (await readComplianceFile(folder + "/report.json")).toString("utf8"),
      ),
    );
    if (report.report_id !== row.analysis_id || report.request_id !== requestId)
      throw new Error("ANALYSIS_SNAPSHOT_MISMATCH");
    validateReviewedRecommendations(
      row.findings ?? [],
      input.reviewedPlan.recommendations,
    );
    const plan = { ...input.reviewedPlan, status: "approved" as const };
    const pdf = await renderReportPdf(report, plan);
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
