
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
