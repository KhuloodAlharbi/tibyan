// Which checks are asked together. Only checks of the same submitted document
// and the same kind share a request, so that the document is sent once.
import "server-only";

import { isClauseReview } from "../clause-review";
import type { Prepared } from "./evaluator";
import type { AssessmentTask } from "./planner";

/** Keeps a shared request comfortably readable for the model. */
const MAX_DOCUMENT_CHARS = 60_000;
const MAX_REGULATION_CHARS = 60_000;

const sum = (texts: Iterable<string>) => [...texts].reduce((total, text) => total + text.length, 0);

/** The size of what a group would share, each passage counted once. */
function fits(group: Prepared[]) {
  const pages = new Set(group.flatMap((item) => item.candidates.map((c) => `${c.page}:${c.text}`)));
  const passages = new Map(group.flatMap((item) =>
    item.task.regulation_evidence.map((hit) => [hit.chunk_id, hit.chunk_text] as const)));
  return sum(pages) <= MAX_DOCUMENT_CHARS && sum(passages.values()) <= MAX_REGULATION_CHARS;
}

/** Checks that may share a request: same document, same rules. */
function byKind<T extends { task: AssessmentTask }>(items: T[]) {
  const kinds = new Map<string, T[]>();
  for (const item of items) {
    const kind = `${item.task.document_type}:${isClauseReview(item.task.requirement.requirement_id)}`;
    kinds.set(kind, [...(kinds.get(kind) ?? []), item]);
  }
  return [...kinds.values()];
}

/** Groups of at most `size`, in which neighbours share an article. */
export function assessmentBatches(items: Prepared[], size: number): Prepared[][] {
  const batches: Prepared[][] = [];
  const source = (item: Prepared) => item.task.requirement.source_chunk_ids[0] ?? "";
  for (const group of byKind(items)) {
    let batch: Prepared[] = [];
    for (const item of group.toSorted((a, b) => source(a).localeCompare(source(b)))) {
      if (batch.length && (batch.length >= size || !fits([...batch, item]))) {
        batches.push(batch);
        batch = [];
      }
      batch.push(item);
    }
    if (batch.length) batches.push(batch);
  }
  return batches;
}

/** The same for findings that only need their review. */
export function reviewBatches<T extends { task: AssessmentTask }>(items: T[], size: number): T[][] {
  return byKind(items).flatMap((group) =>
    Array.from({ length: Math.ceil(group.length / size) }, (_, i) => group.slice(i * size, (i + 1) * size)));
}
