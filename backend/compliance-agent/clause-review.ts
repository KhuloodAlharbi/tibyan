/** Clause checks are saved alongside findings but are not regulatory submission requirements. */
export function clauseReviewId(clauseId: string) {
  return `clause/${clauseId}`;
}

export function isClauseReview(id: string) {
  return id.startsWith("clause/");
}
