
import "server-only";

import { getSubmitted } from "../../requests/store";

import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

export async function loadRequest(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  const requestId = state.input.request_id;

  try {
    const request = await getSubmitted(requestId);

    if (!request) {
      return {
        status: "failed",
        errors: ["REQUEST_NOT_FOUND"],
      };
    }

    if (
      request.status === "compliant" ||
      request.status === "non-compliant"
    ) {
      return {
        status: "failed",
        errors: ["REQUEST_ALREADY_CLOSED"],
      };
    }

    return {
      status: "loading_request",
      request,
    };
  } catch {
    return {
      status: "failed",
      errors: ["REQUEST_LOAD_FAILED"],
    };
  }
}
