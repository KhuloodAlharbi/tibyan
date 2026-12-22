"use server";

// What a request's page asks of its assessment.
import { z } from "zod";

import { complianceThread, markViewed } from "./chat";
import { resumeAssessment, startReassessment } from "./worker";

const RequestId = z.string().regex(/^REQ-\d{1,9}$/);
const Version = z.number().int().positive();

/** The saved results. Reading them never starts an assessment. */
export async function complianceStateAction(requestId: string, language: "ar" | "en") {
  try {
    return await complianceThread(RequestId.parse(requestId), z.enum(["ar", "en"]).parse(language));
  } catch (error) {
    console.error("[compliance] couldn't read the assessments", error);
    return null;
  }
}

export async function markViewedAction(requestId: string, version: number) {
  try {
    await markViewed(RequestId.parse(requestId), Version.parse(version));
    return true;
  } catch (error) {
    console.error("[compliance] couldn't save the read mark", error);
    return false;
  }
}

/** The officer's explicit reassessment of the latest finished version. */
export async function retryAssessmentAction(requestId: string, version: number, selective: boolean) {
  try {
    return await startReassessment(RequestId.parse(requestId), Version.parse(version), z.boolean().parse(selective));
  } catch (error) {
    console.error("[compliance] couldn't retry", error);
    return "failed" as const;
  }
}

/** The officer's request to continue a version its server stopped working on. */
export async function resumeAssessmentAction(requestId: string) {
  try {
    return await resumeAssessment(RequestId.parse(requestId));
  } catch (error) {
    console.error("[compliance] couldn't continue", error instanceof Error ? error.name : "unknown");
    return "failed" as const;
  }
}
