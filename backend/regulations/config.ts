// Regulation uploads: settings and checks shared by the page and the server.

export const regulationConfig = {
  /** PDFs are stored at {root}{group}/<name>.pdf, where the pipeline reads. */
  root: "raw/regulations/",
  /** Folders the pipeline knows. Labels are in messages (officer.regulations). */
  groups: ["sama", "pdpl"],
  maxBytes: 100 * 1024 * 1024,
  /**
   * The original regulations, which can't be deleted from the app. Names
   * without the pipeline's hash; matched however the file is named in storage.
   */
  protectedFiles: [
    "sama/مبادئ_الالتزام_للبنوك_والمصارف_التجارية.pdf",
    "sama/ادارة_المخاطر_السيبرانية.pdf",
    "sama/مبادئ_وقواعد_حماية_عملاء_المؤسسات_المالية.pdf",
    "sama/المستندات_المطلوبة_لاسناد_المهام_الى_طرف_ثالث.pdf",
    "sama/تعليمات_اسناد_المهام_لطرف_ثالث.pdf",
    "pdpl/اللائحة_التنفيذية_لنظام_حماية_البيانات_الشخصية.pdf",
    "pdpl/نظام_حماية_البيانات_الشخصية_سدايا.pdf",
  ],
} as const;

export type RegulationGroup = (typeof regulationConfig.groups)[number];

export const UPLOAD_PROBLEMS = [
  "group",
  "type",
  "size",
  "exists",
  "duplicate",
  "storage",
] as const;
export type UploadProblem = (typeof UPLOAD_PROBLEMS)[number];

export const UPDATE_PROBLEMS = [
  "type",
  "size",
  "duplicate",
  "missing",
  "protected",
  "storage",
] as const;
export type UpdateProblem = (typeof UPDATE_PROBLEMS)[number];

export const DELETE_PROBLEMS = ["missing", "protected", "storage"] as const;
export type DeleteProblem = (typeof DELETE_PROBLEMS)[number];

export interface RegulationFile {
  path: string;
  group: RegulationGroup;
  name: string;
  size: number;
  uploadedAt: string;
  /** Regulations the assistant can search from this file. 0: not processed. */
  regulations: number;
  /** False for the original regulations (protectedFiles): no update or delete. */
  deletable: boolean;
}

export function isGroup(value: unknown): value is RegulationGroup {
  return regulationConfig.groups.some((group) => group === value);
}

/** What's wrong with a chosen file, or null. The server also checks the bytes. */
export function pdfProblem(file: { name: string; size: number }) {
  if (!/\.pdf$/i.test(file.name)) return "type";
  if (file.size === 0 || file.size > regulationConfig.maxBytes) return "size";
  return null;
}

/**
 * The stored name: letters (Arabic too), digits and "-", with "_" for
 * everything else, like the names the pipeline records. Null if nothing is left.
 */
export function storedName(name: string) {
  const base = name
    .normalize("NFC")
    .replace(/\.pdf$/i, "")
    .replace(/[^\p{L}\p{M}\p{N}-]+/gu, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
  return base ? `${base}.pdf` : null;
}
