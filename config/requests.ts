// Outsourcing request settings. Labels are in messages (requests.*).
export const requestConfig = {
  serviceTypes: [
    "cloud-hosting",
    "it-services",
    "payment-processing",
    "customer-support",
    "other",
  ],
  criticalityLevels: ["low", "medium", "high"],
  hostingLocations: ["inside-ksa", "outside-ksa"],

  /** Required document slots, in the order shown. */
  requiredDocuments: ["riskAssessment", "sla", "complianceStatement"],

  files: {
    extensions: ["pdf", "png", "jpg", "jpeg"],
    mimeTypes: ["application/pdf", "image/png", "image/jpeg"],
    maxBytes: 10 * 1024 * 1024,
    maxAdditional: 10,
  },

  maxSubcontractors: 20,

  /**
   * First request number the app assigns (REQ-011): REQ-001 to REQ-010 already
   * exist in raw/requests/requests.json. The app continues from the highest
   * REQ number it finds in storage if that is higher.
   * TODO(backend): the real backend must own this sequence.
   */
  firstRequestNumber: 11,

  /** Where the app writes in the storage container. It writes nowhere else. */
  storage: {
    /** {root}{employee_id}/{request_id}/ holds the documents and request.json */
    root: "raw/requests/submitted_documents/",
    recordName: "request.json",
    /** How long a browser upload link stays valid. */
    uploadLinkMinutes: 10,
    /** Stored file names for the required documents (plus the extension). */
    blobNames: {
      riskAssessment: "risk_assessment",
      sla: "sla",
      complianceStatement: "compliance_statement",
    },
    /** Additional files: additional_01, additional_02, ... */
    additionalPrefix: "additional_",
  },
} as const;
