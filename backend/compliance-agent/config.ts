
import { z } from "zod";

import { DocumentTypeSchema } from "./schemas";

const ConfigSchema = z.object({
  schemaVersion: z.literal("1.0"),
  agentVersion: z.string(),
  defaultLanguage: z.enum(["ar", "en"]),

  retrieval: z.object({
    semanticK: z.number().int().positive(),
    keywordK: z.number().int().positive(),
    topK: z.number().int().positive(),
  }),

  llm: z.object({
    temperature: z.number().min(0).max(1),
    timeoutMs: z.number().int().positive(),
  }),

  requiredDocuments: z.array(DocumentTypeSchema),
  requirementsRegulationId: z.string().min(1),
});

export const agentConfig = ConfigSchema.parse({
  schemaVersion: "1.0",
  agentVersion: "0.1.0",
  defaultLanguage: "ar",

  retrieval: {
    semanticK: 10,
    keywordK: 10,
    topK: 5,
  },

  llm: {
    temperature: 0,
    timeoutMs: 90000,
  },

  requiredDocuments: [
    "contract",
    "risk_assessment",
    "commercial_registration",
    "practice_license",
  ],

  requirementsRegulationId:
    "SAMA-OUTSOURCING-REQUIRED-DOCUMENTS",
});

function positiveInt(name: string, fallback: number, max: number) {
  const value = Number(process.env[name] || fallback);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, max) : fallback;
}

/**
 * How many model requests an assessment makes at once, and how many checks one
 * request may hold. A batch size of 1 asks about every check on its own.
 */
export function assessmentLimits() {
  return {
    concurrency: positiveInt("COMPLIANCE_ASSESSMENT_CONCURRENCY", 3, 12),
    batchSize: positiveInt("COMPLIANCE_ASSESSMENT_BATCH_SIZE", 4, 5),
  };
}
