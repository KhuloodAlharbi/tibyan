"use client";

import type { AnalysisCard } from "@backend/compliance-agent/chat-types";
import type { Recommendation } from "@backend/compliance-agent/schemas";
import { FileText, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Notice } from "@/components/auth/auth-ui";

import { ResponsePanel } from "./response-panel";

export type ActionKind = "report" | "recommendations";

/** One button press, shown as a turn of the chat. */
export function ActionBubble({
  kind,
  typed,
  requestId,
  card,
  report,
  draft,
  onEditDraft,
  onDiscardDraft,
}: {
  kind: ActionKind;
  /** The officer typed it, so their question is already on screen */
  typed: boolean;
  requestId: string;
  card: AnalysisCard;
  report?: "busy" | "in-progress" | "failed";
  draft?: "busy" | "failed" | Recommendation[];
  onEditDraft: (next: Recommendation[]) => void;
  onDiscardDraft: () => void;
}) {
  const t = useTranslations("assistant.compliance");
  const reportUrl = `/api/compliance/report?request=${requestId}&analysis=${card.analysisId}`;
  // A finished report is shown once the next poll says it is there.
  const thinking =
    kind === "report"
      ? report === "busy" || (!report && !card.reportReady)
      : draft === "busy";

  return (
    <div className="flex flex-col gap-4">
      {!typed && (
        <p className="section-light bg-info-tint ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-4 py-3 font-medium">
          {t(kind === "report" ? "report" : "remediation")}
        </p>
      )}
      {thinking ? (
        <div role="status" className="section-light bg-card text-muted-foreground flex items-center gap-3 self-start rounded-2xl border px-5 py-4 text-sm shadow-sm">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          {t("thinking")}
        </div>
      ) : kind === "report" ? (
        <div className="section-light">
          {report ? (
            <Notice tone={report === "failed" ? "error" : "pending"}>
              {t(report === "failed" ? "reportFailed" : "reportBusy")}
            </Notice>
          ) : (
            <p className="bg-card flex flex-wrap items-center gap-4 rounded-2xl border px-5 py-4 text-sm shadow-sm">
              <FileText aria-hidden className="size-4" />
              <span className="font-medium">{t("reportFile", { version: card.version })}</span>
              <a className="underline" href={reportUrl} target="_blank" rel="noreferrer">{t("view")}</a>
              <a className="underline" href={`${reportUrl}&download=1`}>{t("download")}</a>
            </p>
          )}
        </div>
      ) : draft ? (
        <div className="section-light flex flex-col gap-3">
          {draft === "failed" && <Notice tone="error">{t("draftFailed")}</Notice>}
          <ResponsePanel
            requestId={requestId}
            analysisId={card.analysisId}
            version={card.version}
            draft={Array.isArray(draft) ? draft : undefined}
            onEdit={onEditDraft}
            onDiscard={onDiscardDraft}
          />
        </div>
      ) : null}
    </div>
  );
}
