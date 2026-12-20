import { requestConfig } from "@backend/config/requests";
import { useTranslations } from "next-intl";

/** Names a submitted document: "risk_assessment" -> "Risk assessment". */
export function useDocumentLabel() {
  const labels = useTranslations("requests.form.documents");
  return (slot: string) => {
    const key = requestConfig.requiredDocuments.find(
      (k) => requestConfig.storage.blobNames[k] === slot,
    );
    return key ? labels(key) : slot;
  };
}
