import type { RegulationHit } from "./search";

/** The passages as the model reads them, each starting with its id. */
export const passagesText = (hits: RegulationHit[]) =>
  hits
    .map(
      (hit) =>
        `[${hit.chunk_id}] ${hit.regulation_title_ar ?? hit.regulation_id}` +
        (hit.article_label ? ` | ${hit.article_label}` : "") +
        `\n${hit.chunk_text}`,
    )
    .join("\n\n---\n\n");
