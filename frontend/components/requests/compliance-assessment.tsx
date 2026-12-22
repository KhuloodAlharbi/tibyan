"use client";

import type { AssistantSource, DocumentHighlight } from "@backend/assistant/types";
import {
  complianceStateAction,
  markViewedAction,
  resumeAssessmentAction,
  retryAssessmentAction,
} from "@backend/compliance-agent/actions";
import type { ComplianceThread } from "@backend/compliance-agent/chat-types";
import type { Recommendation } from "@backend/compliance-agent/schemas";
import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { AnalysisResult, ProcessingStatus } from "@/components/assistant/analysis-result";
import { RequestDocumentView } from "@/components/assistant/request-documents";
import { ResponsePanel } from "@/components/assistant/response-panel";
import { SourceList } from "@/components/assistant/source-list";
import { Notice } from "@/components/auth/auth-ui";
import { DecisionForm } from "@/components/requests/decision-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

/** How often the results are read again */
const POLL_MS = 5_000;
/** A new run shows up in the results well before this */
const START_MS = 60_000;

/** The restart the officer asked for, until the results show it running */
type Starting = { kind: "full" | "selective" | "resume"; version: number };

function stillStarting({ kind, version }: Starting, { results }: ComplianceThread) {
  const latest = results.at(-1);
  return latest?.version === version && (kind !== "resume" || latest.interrupted);
}

/** What a citation opened beside the page */
type Cited =
  | { kind: "document"; highlights: DocumentHighlight[]; index: number }
  | { kind: "sources"; sources: AssistantSource[]; open: string | null };

/** The request's gap analysis and decision, on the officer's page of it. */
export function ComplianceAssessment({
  requestId,
  open: requestOpen,
}: {
  requestId: string;
  /** Still awaiting a final decision */
  open: boolean;
}) {
  const t = useTranslations("assistant.compliance");
  const locale = useLocale() as Locale;
  const [thread, setThread] = useState<ComplianceThread | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  // Null follows the latest version; an older one stays until changed.
  const [version, setVersion] = useState<number | null>(null);
  const [retryProblem, setRetryProblem] = useState<"retryFailed" | "retryBusy" | null>(null);
  const [starting, setStarting] = useState<Starting | null>(null);
  const [cited, setCited] = useState<Cited | null>(null);
  const [rewrites, setRewrites] = useState<Record<string, "busy" | "failed">>({});
  const router = useRouter();
  // By analysis version. Drafts stay in the page until the response is sent.
  const [reports, setReports] = useState<Record<string, "busy" | "in-progress" | "failed">>({});
  const [drafts, setDrafts] = useState<Record<string, "busy" | "failed" | Recommendation[]>>({});

  // Results arrive by themselves. Reading them never starts an assessment.
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (document.visibilityState === "visible") {
        const next = await complianceStateAction(requestId, locale).catch(() => null);
        if (stopped) return;
        setUnreadable(!next);
        if (next) {
          setThread(next);
          setStarting((now) => (now && stillStarting(now, next) ? now : null));
        }
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [requestId, locale]);

  // It was accepted but never appeared: say so, and allow another try.
  useEffect(() => {
    if (!starting) return;
    const timer = setTimeout(() => {
      setStarting(null);
      setRetryProblem("retryFailed");
    }, START_MS);
    return () => clearTimeout(timer);
  }, [starting]);

  const results = thread?.results ?? [];
  const card = results.find((item) => item.version === version) ?? results.at(-1);
  const openSource = cited?.kind === "sources" ? cited.open : null;

  // A completed result on screen has been read.
  const seen = card?.status === "completed" ? card.version : null;
  useEffect(() => {
    if (seen !== null) markViewedAction(requestId, seen).catch(() => {});
  }, [requestId, seen]);

  useEffect(() => {
    if (openSource) document.getElementById(`source-${openSource}`)?.scrollIntoView({ block: "nearest" });
  }, [openSource]);

  // The response rests on a completed version: the one on show, or the latest.
  const answered = card?.status === "completed" ? card : results.findLast((item) => item.status === "completed");
  const draft = answered ? drafts[answered.analysisId] : undefined;
  const report = card ? reports[card.analysisId] : undefined;

  const post = (path: string, analysisId: string) =>
    fetch(path, { method: "POST", body: JSON.stringify({ requestId, analysisId }) }).then((response) => {
      if (!response.ok) throw new Error("refused");
      return response.json();
    });

  /** The report's link arrives with the next poll. */
  async function makeReport(analysisId: string) {
    setReports((all) => ({ ...all, [analysisId]: "busy" }));
    const status = await post("/api/compliance/report", analysisId)
      .then((body) => body.status as string)
      .catch(() => "failed");
    setReports((all) => {
      const next = { ...all };
      if (status === "ready") delete next[analysisId];
      else next[analysisId] = status === "in_progress" ? "in-progress" : "failed";
      return next;
    });
  }

  /** The new text arrives with the next poll. */
  async function rewriteText(analysisId: string) {
    setRewrites((all) => ({ ...all, [analysisId]: "busy" }));
    const status = await post("/api/compliance/analysis", analysisId)
      .then((body) => body.status as string)
      .catch(() => "failed");
    setRewrites((all) => {
      const next = { ...all };
      if (status === "written") delete next[analysisId];
      else next[analysisId] = "failed";
      return next;
    });
  }

  async function makeDraft(analysisId: string) {
    setDrafts((all) => ({ ...all, [analysisId]: "busy" }));
    const next = await post("/api/compliance/recommendations", analysisId)
      .then((body) => body.recommendations as Recommendation[])
      .catch(() => "failed" as const);
    setDrafts((all) => ({ ...all, [analysisId]: next }));
  }

  const problemOf = (result: string) =>
    result === "started" ? null : result === "busy" ? "retryBusy" as const : "retryFailed" as const;

  /** The buttons stay busy until a poll shows the run, or it is refused. */
  async function start(next: Starting, action: () => Promise<string>) {
    setRetryProblem(null);
    setStarting(next);
    const problem = problemOf(await action().catch(() => "failed"));
    setRetryProblem(problem);
    if (problem) setStarting(null);
    else setVersion(null);
  }

  const resume = (from: number) =>
    start({ kind: "resume", version: from }, () => resumeAssessmentAction(requestId));

  const retry = (from: number, selective: boolean) =>
    start({ kind: selective ? "selective" : "full", version: from }, () => retryAssessmentAction(requestId, from, selective));

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("section")}</h2>
        {results.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            {t("versionLabel")}
            <select
              className="bg-card border-border min-h-11 rounded-lg border px-3"
              value={card?.version}
              onChange={(event) => {
                const next = Number(event.target.value);
                setCited(null);
                setVersion(next === results.at(-1)!.version ? null : next);
              }}
            >
              {results.map((item) => (
                <option key={item.analysisId} value={item.version}>
                  {item.version}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {unreadable && <Notice tone="error">{t("unreadable")}</Notice>}
      {!thread && !unreadable && <p className="text-muted-foreground text-sm">{t("thinking")}</p>}
      {thread?.processing && <ProcessingStatus processing={thread.processing} />}

      {card && (
        <AnalysisResult
          key={card.analysisId}
          requestId={requestId}
          card={card}
          report={report}
          draft={drafts[card.analysisId]}
          onReport={() => makeReport(card.analysisId)}
          onDraft={requestOpen ? () => makeDraft(card.analysisId) : undefined}
          rewrite={rewrites[card.analysisId]}
          onRewrite={!thread!.closed && (card.status === "completed" || card.partial)
            ? () => rewriteText(card.analysisId)
            : undefined}
          onShowEvidence={(highlights, index) => setCited({ kind: "document", highlights, index })}
          onShowSources={(sources, open) => setCited({ kind: "sources", sources, open })}
          onResume={!thread!.closed && card === results.at(-1) ? () => resume(card.version) : undefined}
          starting={starting?.kind}
          startProblem={retryProblem ? t(retryProblem) : undefined}
          onRetry={
            !thread!.closed && (card.status === "completed" || card.status === "failed") && card === results.at(-1)
              ? (selective) => retry(card.version, selective)
              : undefined
          }
        />
      )}

      {(report === "failed" || report === "in-progress") && (
        <Notice tone={report === "failed" ? "error" : "pending"}>
          {t(report === "failed" ? "reportFailed" : "reportBusy")}
        </Notice>
      )}
      {draft === "failed" && <Notice tone="error">{t("draftFailed")}</Notice>}

      {/* One place to decide. Without a completed assessment it still works. */}
      {requestOpen && (thread || unreadable) && (answered ? (
        <ResponsePanel
          key={`response-${answered.analysisId}`}
          requestId={requestId}
          analysisId={answered.analysisId}
          version={answered.version}
          requirements={answered.requirements}
          draft={Array.isArray(draft) ? draft : undefined}
          onEdit={(next) => setDrafts((all) => ({ ...all, [answered.analysisId]: next }))}
          onDiscard={() => setDrafts((all) => {
            const next = { ...all };
            delete next[answered.analysisId];
            return next;
          })}
          onSent={() => router.refresh()}
        />
      ) : (
        <DecisionForm requestId={requestId} />
      ))}

      {cited && (
        <aside
          aria-label={t("panel")}
          className="bg-card border-border fixed inset-y-0 end-0 z-40 flex w-full flex-col border-s shadow-xl sm:w-[30rem]"
          onKeyDown={(event) => event.key === "Escape" && setCited(null)}
        >
          <div className="flex items-center justify-between border-b p-3">
            <h3 className="font-semibold">{t("panel")}</h3>
            <Button autoFocus variant="ghost" size="sm" onClick={() => setCited(null)}>
              <X aria-hidden />
              {t("closePanel")}
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {cited.kind === "sources" ? (
              <SourceList sources={cited.sources} selected={cited.open} onSelect={(open) => setCited({ ...cited, open })} />
            ) : (
              <RequestDocumentView
                key={cited.highlights[cited.index].document}
                documentRef={cited.highlights[cited.index].document!}
                highlights={cited.highlights}
                selected={cited.index}
                onSelect={(index) => setCited({ ...cited, index })}
              />
            )}
          </div>
        </aside>
      )}
    </section>
  );
}
