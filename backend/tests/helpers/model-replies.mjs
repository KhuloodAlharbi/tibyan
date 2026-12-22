// Turns a fake model reply written in the earlier reply shape into the
// current one, so older tests keep testing what they were written for.
// Only missing fields are filled in: a test that sends the new fields
// (conformity, rule_basis, statement_support, tri-state check results)
// is passed through unchanged.

/** True when the request is a statement (clause) review, not a requirement check. */
function isStatementRequest(body) {
  const system = body.messages?.find((message) => message.role === "system")?.content ?? "";
  return system.includes("STEP 1 - DOCUMENT SUPPORT") || system.includes("ONE statement extracted from a submitted document");
}

/** The conformity a status implies, keeping the gap type code now derives from it. */
function conformityFor(draft, statement) {
  if (statement && draft.applicable_rule === false) return "not_governed";
  switch (draft.status) {
    case "compliant": return "meets";
    case "insufficient_evidence": return "unclear";
    case "not_applicable": return "not_governed";
    case "partially_compliant":
      return draft.gap_type === "conflict" ? "conflicts"
        : draft.gap_type === "missing_provision" && !statement ? "missing" : "partly_meets";
    default:
      return draft.gap_type === "missing_provision" && !statement ? "missing" : "conflicts";
  }
}

function upgradeDraft(draft, statement) {
  if (!draft || typeof draft !== "object") return draft;
  if ("conformity" in draft) return "confirmation_needed" in draft ? draft : { ...draft, confirmation_needed: null };
  return {
    ...draft,
    grounding: draft.grounding ?? (statement ? null : "supported"),
    statement_support: draft.statement_support ?? (statement ? "supported" : null),
    rule_basis: draft.rule_basis ?? "The cited provision states what the document must contain.",
    conformity: conformityFor(draft, statement),
    confirmation_needed: draft.confirmation_needed ?? null,
  };
}

const result = (check) => (check && typeof check === "object" && typeof check.passed === "boolean"
  ? { result: check.passed ? "passed" : "failed", reason: check.reason ?? "" }
  : check);

function upgradeVerdict(verdict, statement) {
  if (!verdict || typeof verdict !== "object") return verdict;
  const out = Object.fromEntries(Object.entries(verdict).map(([key, value]) => [key, result(value)]));
  if (!statement || "statement_in_document" in out) return out;
  // The earlier statement review answered the requirement-check questions.
  const passed = (...names) => names.every((name) => out[name]?.result !== "failed");
  const reasons = (...names) => names.map((name) => out[name]?.reason).filter(Boolean).join(" ")
    || "Checked against the cited article.";
  const { requirement, status, gap, applicability, ...rest } = out;
  void requirement; void status; void gap; void applicability;
  return {
    ...rest,
    statement_in_document: { result: "passed", reason: "The statement is on the page." },
    article_governs_topic: { result: passed("requirement") ? "passed" : "failed", reason: reasons("requirement") },
    verdict_matches_article: {
      result: passed("status", "gap", "applicability") ? "passed" : "failed",
      reason: reasons("status", "gap", "applicability"),
    },
  };
}

/** The reply `value` upgraded for the request `body` (parsed JSON) it answers. */
export function upgradeReply(body, value) {
  if (!value || typeof value !== "object") return value;
  const name = body.response_format?.json_schema?.name;
  const statement = isStatementRequest(body);
  const each = (fix) => ("items" in value && Array.isArray(value.items)
    ? { ...value, items: value.items.map((item) => fix(item, statement)) }
    : fix(value, statement));
  if (name === "compliance_assessment" || name === "compliance_assessment_batch") return each(upgradeDraft);
  if (name === "finding_verification" || name === "finding_verification_batch") return each(upgradeVerdict);
  if (name === "requirement_grounding") return upgradeVerdict(value, false);
  return value;
}

/** The same for a reply given as a JSON string; anything that is not JSON is passed through. */
export function upgradeContent(body, content) {
  if (typeof content !== "string") return content;
  try {
    return JSON.stringify(upgradeReply(body, JSON.parse(content)));
  } catch {
    return content;
  }
}

/**
 * From now on, every fake fetch a test assigns has its model replies
 * upgraded. Other responses (retrieval service, errors, non-JSON) are
 * returned as they are.
 */
export function upgradeFakeReplies() {
  let current;
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    get: () => current,
    set(fake) {
      current = typeof fake !== "function" ? fake : async (url, init = {}) => {
        const response = await fake(url, init);
        if (!(response instanceof Response) || typeof init.body !== "string") return response;
        let body;
        let data;
        try {
          body = JSON.parse(init.body);
          data = await response.clone().json();
        } catch {
          return response;
        }
        const message = data?.choices?.[0]?.message;
        if (!body?.response_format || typeof message?.content !== "string") return response;
        message.content = upgradeContent(body, message.content);
        return new Response(JSON.stringify(data), { status: response.status, headers: response.headers });
      };
    },
  });
}
