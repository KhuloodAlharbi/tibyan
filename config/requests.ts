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

  /** First mock request number. The real backend assigns IDs. */
  firstRequestNumber: 2042,
} as const;

export type ServiceType = (typeof requestConfig.serviceTypes)[number];
export type Criticality = (typeof requestConfig.criticalityLevels)[number];
export type HostingLocation = (typeof requestConfig.hostingLocations)[number];
export type RequiredDocument = (typeof requestConfig.requiredDocuments)[number];
