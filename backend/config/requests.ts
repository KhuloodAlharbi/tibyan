// Outsourcing request settings. Labels are in messages (requests.*).
export const requestConfig = {
  /** Required documents, in the order shown. All four are required. */
  requiredDocuments: [
    "contract",
    "riskAssessment",
    "commercialRegistration",
    "practiceLicense",
  ],

  files: {
    extensions: ["pdf", "png", "jpg", "jpeg"],
    mimeTypes: ["application/pdf", "image/png", "image/jpeg"],
    maxBytes: 10 * 1024 * 1024,
  },

  /**
   * request_status values. The app writes the first one when a request is
   * submitted; the review sets the others later.
   */
  statuses: ["Pending Review", "Needs Adjustment", "Approved", "Rejected"],

  /**
   * First request number the app assigns (REQ-011): REQ-001 to REQ-010 already
   * exist in raw/requests/requests.json. The app continues from the highest
   * REQ number it finds in storage if that is higher.
   * The database sequence (request_number_seq) assigns the numbers.
   */
  firstRequestNumber: 11,

  /** Where the app writes in the storage container. It writes nowhere else. */
  storage: {
    /** Records at {root}{REQ}.json, documents at {root}submitted_documents/{REQ}/ */
    root: "raw/requests/",
    /** How long a browser upload link stays valid. */
    uploadLinkMinutes: 10,
    /** How long a read-only link to view a submitted document stays valid. */
    viewLinkMinutes: 5,
    /** Stored file names for the documents (plus the extension). */
    blobNames: {
      contract: "contract",
      riskAssessment: "risk_assessment",
      commercialRegistration: "commercial_registration",
      practiceLicense: "practice_license",
    },
  },
} as const;
