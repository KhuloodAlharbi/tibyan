// What a running assessment has paid for so far, kept in its own row so that an
// interrupted run continues instead of starting over. It is used only while the
// submission, the regulations and the assessment settings are all unchanged,
// and it is gone once the version is finished.
import "server-only";

import { z } from "zod";

import { logEvent } from "../logs";
import type { FinishedChecks } from "./assessment/run-tasks";
import {
  type ComplianceRetrievalResponse,
  ComplianceRetrievalResponseSchema,
  DocumentRetrievalSchema,
  QueryEvidenceSchema,
  type RetrievedEvidence,
  RetrievedEvidenceSchema,
} from "./retrieval-schema";
import type { Fingerprint } from "./retry-state";
import { FindingSchema } from "./schemas";

/** Columns of a version for reading, without the checkpoint only its run needs. */
export const VERSION_COLUMNS =
  "*, assessment_context - 'checkpoint' - 'checkpoint_results' AS assessment_context";

const SAVE_EVERY_MS = 20_000;

// Searches share passages, so each is kept once and searches list their ids.
const CompactSchema = ComplianceRetrievalResponseSchema.extend({
  source_chunks: z.array(z.string()),
  documents: z.array(DocumentRetrievalSchema.extend({
    retrievals: z.array(QueryEvidenceSchema.extend({ results: z.array(z.string()) })),
  })),
});
const SavedSchema = z.object({
  checkpoint: z.object({
    fingerprint: z.record(z.string(), z.string()),
    evidence: CompactSchema,
    passages: z.array(RetrievedEvidenceSchema),
  }),
  checkpoint_results: z.object({
    done: z.array(z.tuple([z.string(), z.object({
      finding: FindingSchema,
      verification_status: z.enum(["verified", "rejected", "skipped"]),
      reason: z.string().nullable(),
    })])),
    evaluated: z.array(z.tuple([z.string(), FindingSchema])),
  }).nullish(),
});

function compact(evidence: ComplianceRetrievalResponse) {
  const passages = new Map<string, RetrievedEvidence>();
  const ids = (items: RetrievedEvidence[]) => items.map((item) => {
    // Its layout is read from the database when it is shown.
    passages.set(item.chunk_id, { ...item, metadata: null });
    return item.chunk_id;
  });
  return {
    evidence: {
      ...evidence,
      documents: evidence.documents.map((document) => ({
        ...document,
        retrievals: document.retrievals.map((item) => ({ ...item, results: ids(item.results) })),
      })),
      // Last, because the copy read by its id is the one that counts.
      source_chunks: ids(evidence.source_chunks ?? []),
    },
    passages: [...passages.values()],
  };
}

function expand({ evidence, passages }: z.infer<typeof SavedSchema>["checkpoint"]): ComplianceRetrievalResponse {
  const known = new Map(passages.map((item) => [item.chunk_id, item]));
  const items = (ids: string[]) => ids.map((id, index) => {
    const passage = known.get(id);
    if (!passage) throw new Error("CHECKPOINT_PASSAGE_MISSING");
    return { ...passage, rank: index + 1, final_rank: index + 1 };
  });
  return {
    ...evidence,
    documents: evidence.documents.map((document) => ({
      ...document,
      retrievals: document.retrievals.map((item) => ({ ...item, results: items(item.results) })),
    })),
    source_chunks: items(evidence.source_chunks).map((item) => ({ ...item, rank: 1, final_rank: 1 })),
  };
}

export class Checkpoint {
  /** The interrupted run's finished checks, once its evidence is accepted */
  resumed: FinishedChecks | undefined;
  private started = false;
  private savedAt = Date.now();
  private writing: Promise<void> = Promise.resolve();

  constructor(
    /** The row's assessment_context, whatever it holds */
    private readonly saved: unknown,
    /** Merges these keys into it */
    private readonly write: (patch: Record<string, unknown>) => Promise<unknown>,
  ) {}

  /** The interrupted run's evidence, if everything it depends on is unchanged. */
  evidence(fingerprint: Fingerprint | null): ComplianceRetrievalResponse | null {
    const parsed = SavedSchema.safeParse(this.saved);
    if (!fingerprint || !parsed.success) return null;
    const { checkpoint, checkpoint_results: results } = parsed.data;
    if (Object.entries(fingerprint).some(([key, value]) => checkpoint.fingerprint[key] !== value)) return null;
    try {
      const evidence = expand(checkpoint);
      this.resumed = { done: new Map(results?.done), evaluated: new Map(results?.evaluated) };
      this.started = true;
      return evidence;
    } catch {
      return null;
    }
  }

  /** Keeps new evidence, and forgets checks that rested on other evidence. */
  async start(fingerprint: Fingerprint | null, evidence: ComplianceRetrievalResponse) {
    // Unusable without a fingerprint; and a failed extraction deserves a new try.
    if (!fingerprint || evidence.documents.some((item) => item.issues.includes("CLAUSE_EXTRACTION_FAILED"))) return;
    this.started = true;
    await this.save({ checkpoint: { fingerprint, ...compact(evidence) }, checkpoint_results: null });
  }

  /** Keeps the finished checks, now and then: one write at a time. */
  update({ done, evaluated }: FinishedChecks) {
    if (!this.started || Date.now() - this.savedAt < SAVE_EVERY_MS) return;
    this.savedAt = Date.now();
    const patch = { checkpoint_results: { done: [...done], evaluated: [...evaluated] } };
    this.writing = this.writing.then(() => this.save(patch));
  }

  /** Waits for the last write, so that nothing is written after the result. */
  settle() {
    return this.writing;
  }

  /** Losing a checkpoint costs time later, never the current run. */
  private async save(patch: Record<string, unknown>) {
    try {
      await this.write(patch);
    } catch {
      void logEvent("llm", "assessment.checkpoint.skipped");
    }
  }
}

/** Given to the graph by the code that owns the version's row. */
export interface RunHooks {
  checkpoint?: Checkpoint;
  /** Makes validated findings available before their analysis is written */
  saveFindings?: (state: unknown) => Promise<void>;
}

export const hooksOf = (config?: { configurable?: Record<string, unknown> }): RunHooks =>
  (config?.configurable?.hooks as RunHooks | undefined) ?? {};
