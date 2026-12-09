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

/** Field types only. Drafts are saved with just this (plus a provider name). */
const fields = {
  requestTitle: z.string().trim().max(200),
  providerName: z.string().trim().max(200),
  requestDescription: z.string().trim().max(4000),
  documents: z.object({
    contract: validFile.nullable(),
    riskAssessment: validFile.nullable(),
    commercialRegistration: validFile.nullable(),
    practiceLicense: validFile.nullable(),
  }),
};

export const draftSchema = z.object({
  ...fields,
  providerName: fields.providerName.min(1, "draftNeedsName"),
});

export type RequestFormValues = z.infer<typeof draftSchema>;

export type DocumentKey = keyof RequestFormValues["documents"];

export const EMPTY_REQUEST: RequestFormValues = {
  requestTitle: "",
  providerName: "",
  requestDescription: "",
  documents: {
    contract: null,
    riskAssessment: null,
    commercialRegistration: null,
    practiceLicense: null,
  },
};

/** Error codes. The form turns them into text (requests.form.errors.*). */
export type RequestErrorKey =
  "requestTitle" | "providerName" | "requestDescription" | DocumentKey;

type Msg = (key: RequestErrorKey) => string;

/** Full rules for submitting. Pass a translator, or nothing for codes. */
export function submitSchema(msg: Msg = (key) => key) {
  const required = (schema: z.ZodString, key: RequestErrorKey) =>
    schema.refine((v) => v !== "", msg(key));
  const requiredFile = (key: DocumentKey) =>
    validFile.nullable().refine((v) => v !== null, msg(key));

  return z.object({
    requestTitle: required(fields.requestTitle, "requestTitle"),
    providerName: required(fields.providerName, "providerName"),
    requestDescription: required(
      fields.requestDescription,
      "requestDescription",
    ),
    documents: z.object({
      contract: requiredFile("contract"),
      riskAssessment: requiredFile("riskAssessment"),
      commercialRegistration: requiredFile("commercialRegistration"),
      practiceLicense: requiredFile("practiceLicense"),
    }),
  });
}
