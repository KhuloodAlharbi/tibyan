// Outsourcing request form: values and validation.
// Shared by the form (client) and the server actions, so both check the same rules.

import { requestConfig } from "@backend/config/requests";
import { z } from "zod";

const { files } = requestConfig;

/**
 * File details. The file itself goes straight from the browser to storage;
 * `key` links these details to the File kept in the browser (file-drop.tsx).
 */
export const fileMetaSchema = z.object({
  key: z.string().min(1).max(64),
  name: z.string().min(1).max(255),
  size: z.number().int().nonnegative(),
  type: z.string().max(100),
});
export type FileMeta = z.infer<typeof fileMetaSchema>;

/** Why a file can't be attached, or null if it's fine. */
export function fileProblem(file: FileMeta): "type" | "size" | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const typeOk =
    (files.extensions as readonly string[]).includes(ext) &&
    (file.type === "" ||
      (files.mimeTypes as readonly string[]).includes(file.type));
  if (!typeOk) return "type";
  if (file.size > files.maxBytes) return "size";
  return null;
}

const validFile = fileMetaSchema.refine((f) => fileProblem(f) === null, {
  message: "fileInvalid",
});

const orEmpty = <T extends readonly [string, ...string[]]>(values: T) =>
  z.union([z.literal(""), z.enum(values)]);

/** Field types only. Drafts are saved with just this (plus a provider name). */
const fields = {
  requestTitle: z.string().trim().max(200),
  providerName: z.string().trim().max(200),
  serviceType: orEmpty(requestConfig.serviceTypes),
  serviceDescription: z.string().trim().max(4000),
  criticality: orEmpty(requestConfig.criticalityLevels),
  criticalityJustification: z.string().trim().max(4000),
  hostingLocation: orEmpty(requestConfig.hostingLocations),
  hostingCountry: z.string().trim().max(100),
  processesPersonalData: orEmpty(["yes", "no"]),
  subcontractors: z
    .array(z.string().trim().min(1).max(200))
    .max(requestConfig.maxSubcontractors),
  noSubcontractors: z.boolean(),
  documents: z.object({
    riskAssessment: validFile.nullable(),
    sla: validFile.nullable(),
    complianceStatement: validFile.nullable(),
    additional: z.array(validFile).max(files.maxAdditional),
  }),
};

export const draftSchema = z.object({
  ...fields,
  providerName: fields.providerName.min(1, "draftNeedsName"),
});

export type RequestFormValues = z.infer<typeof draftSchema>;

export const EMPTY_REQUEST: RequestFormValues = {
  requestTitle: "",
  providerName: "",
  serviceType: "",
  serviceDescription: "",
  criticality: "",
  criticalityJustification: "",
  hostingLocation: "",
  hostingCountry: "",
  processesPersonalData: "",
  subcontractors: [],
  noSubcontractors: false,
  documents: {
    riskAssessment: null,
    sla: null,
    complianceStatement: null,
    additional: [],
  },
};

/** Error codes. The form turns them into text (requests.form.errors.*). */
export type RequestErrorKey =
  | "requestTitle"
  | "providerName"
  | "serviceType"
  | "serviceDescription"
  | "criticality"
  | "criticalityJustification"
  | "hostingLocation"
  | "hostingCountry"
  | "processesPersonalData"
  | "subcontractors"
  | "riskAssessment"
  | "sla"
  | "complianceStatement";

type Msg = (key: RequestErrorKey) => string;

// Run conditional checks even when other fields have errors,
// so every problem shows on the first submit.
const always = { when: () => true };

/** Full rules for submitting. Pass a translator, or nothing for codes. */
export function submitSchema(msg: Msg = (key) => key) {
  const required = <T extends z.ZodType<string>>(
    schema: T,
    key: RequestErrorKey,
  ) => schema.refine((v) => v !== "", msg(key));
  const requiredFile = (key: RequiredDocumentKey) =>
    validFile.nullable().refine((v) => v !== null, msg(key));

  return z
    .object({
      ...fields,
      requestTitle: required(fields.requestTitle, "requestTitle"),
      providerName: required(fields.providerName, "providerName"),
      serviceType: required(fields.serviceType, "serviceType"),
      serviceDescription: required(
        fields.serviceDescription,
        "serviceDescription",
      ),
      criticality: required(fields.criticality, "criticality"),
      hostingLocation: required(fields.hostingLocation, "hostingLocation"),
      processesPersonalData: required(
        fields.processesPersonalData,
        "processesPersonalData",
      ),
      documents: z.object({
        riskAssessment: requiredFile("riskAssessment"),
        sla: requiredFile("sla"),
        complianceStatement: requiredFile("complianceStatement"),
        additional: fields.documents.shape.additional,
      }),
    })
    .refine(
      (v) =>
        v.criticality !== "high" || v.criticalityJustification?.trim() !== "",
      {
        path: ["criticalityJustification"],
        message: msg("criticalityJustification"),
        ...always,
      },
    )
    .refine(
      (v) =>
        v.hostingLocation !== "outside-ksa" || v.hostingCountry?.trim() !== "",
      { path: ["hostingCountry"], message: msg("hostingCountry"), ...always },
    )
    .refine((v) => v.noSubcontractors || (v.subcontractors?.length ?? 0) > 0, {
      path: ["subcontractors"],
      message: msg("subcontractors"),
      ...always,
    });
}

type RequiredDocumentKey = Extract<
  RequestErrorKey,
  "riskAssessment" | "sla" | "complianceStatement"
>;
