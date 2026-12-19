// Regulation uploads: settings and checks shared by the page and the server.

export const regulationConfig = {
  /** PDFs are stored at {root}{group}/<name>.pdf, where the pipeline reads. */
  root: "raw/regulations/",
  /** Folders the pipeline knows. Labels are in messages (officer.regulations). */
  groups: ["sama", "pdpl"],
  maxBytes: 100 * 1024 * 1024,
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

export interface RegulationFile {
  path: string;
  group: RegulationGroup;
  name: string;
  size: number;
  uploadedAt: string;
  /** Regulations the assistant can search from this file. 0: not processed. */
  regulations: number;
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
