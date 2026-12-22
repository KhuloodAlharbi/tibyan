"use client";

import type { RequirementCard } from "@backend/compliance-agent/chat-types";
import { followUpLabels, planFollowUp } from "@backend/compliance-agent/plan-follow-up";
import type { Recommendation } from "@backend/compliance-agent/schemas";
import type { Decision, DecisionInput, DecisionResult } from "@backend/requests/decision";
import { Check, FileText, Loader2, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { DecisionForm } from "@/components/requests/decision-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDocumentLabel } from "@/lib/document-label";

/**
 * The officer's decision on a completed assessment. Choosing "needs adjustment"
 * offers a PDF of proposed solutions: drafted on request, read and edited here,
 * approved, then sent with the decision. Nothing is saved until it is sent.
 */
export function ResponsePanel({
  requestId,
  analysisId,
  version,
  requirements,
  draft,
  onDraft,
  onEdit,
  onDiscard,
  onSent,
}: {
  requestId: string;
  analysisId: string;
  version: number;
  requirements: RequirementCard[];
  /** Kept in the page only: gone on reload, saved only when submitted */
  draft?: "busy" | "failed" | Recommendation[];
  /** Drafts the solutions for this version */
  onDraft: () => void;
  onEdit: (next: Recommendation[]) => void;
  onDiscard: () => void;
  /** The decision was recorded */
  onSent?: () => void;
}) {
  const t = useTranslations("assistant.compliance.response");
  const compliance = useTranslations("assistant.compliance");
  const [decision, setDecision] = useState<Decision | null>(null);
  // Whether the officer wants the solutions PDF with "needs adjustment"
  const [wantsPlan, setWantsPlan] = useState<boolean | null>(null);
  const [approved, setApproved] = useState(false);
  const [summary, setSummary] = useState(() => t("defaultSummary", { version }));
  const [attachment, setAttachment] = useState<File | null>(null);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  // One ID per distinct content, so sending the same thing again is harmless.
  const command = useRef({ content: "", id: "" });
  const followUp = planFollowUp(requirements);
  const labels = followUpLabels[useLocale() === "ar" ? "ar" : "en"];
  const documentLabel = useDocumentLabel();
  const solutions = Array.isArray(draft) ? draft : undefined;
  const adjusting = decision === "needs-review";
  const withPlan = adjusting && wantsPlan === true;
  const hasSolutions = solutions !== undefined && (solutions.length > 0 || followUp.length > 0);
  // The approved draft's PDF, remade after each round of editing.
  const [pdf, setPdf] = useState<{ plan: string; url: string | null } | null>(null);
  const plan = withPlan && hasSolutions && approved && !editing ? JSON.stringify({ summary, recommendations: solutions }) : null;
  const ready = pdf?.plan === plan ? pdf : null;
  // "Needs adjustment" waits for the answer and, with the PDF, for its approval.
  const blocked = adjusting && (wantsPlan === null || (withPlan && (!solutions || (hasSolutions && !ready?.url))));

  useEffect(() => {
    if (!plan) return;
    let url: string | null = null;
    let cancelled = false;
    fetch("/api/compliance/recommendations/pdf", {
      method: "POST",
      body: JSON.stringify({ requestId, analysisId, plan: JSON.parse(plan) }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("refused");
        const blob = await response.blob();
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPdf({ plan, url });
      })
      .catch(() => !cancelled && setPdf({ plan, url: null }));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [plan, requestId, analysisId]);

  function choosePlan(yes: boolean) {
    setWantsPlan(yes);
    setApproved(false);
    setPdf(null);
    if (yes && (draft === undefined || draft === "failed")) onDraft();
  }

  async function send(input: DecisionInput): Promise<DecisionResult> {
    setSaved(false);
    // Solutions are sent only with "needs adjustment", once approved.
    const reviewedPlan = input.decision === "needs-review" && withPlan && hasSolutions && approved
      ? { summary, recommendations: solutions! }
      : undefined;
    const content = JSON.stringify([input, reviewedPlan, attachment?.name, attachment?.size, attachment?.lastModified]);
    if (command.current.content !== content) {
      command.current = { content, id: crypto.randomUUID() };
    }
    const form = new FormData();
    form.set("response", JSON.stringify({ ...input, analysisId, reviewedPlan, responseId: command.current.id }));
    if (attachment) form.set("attachment", attachment);
    const response = await fetch("/api/compliance/response", { method: "POST", body: form });
    const result = (await response.json()) as DecisionResult;
    setSaved(result.ok);
    if (result.ok) {
      setWantsPlan(null);
      setApproved(false);
      onSent?.();
    }
    return result;
  }

  return (
    <div className="section-light flex flex-col gap-4">
      <DecisionForm requestId={requestId} send={send} onDecisionChange={setDecision} blocked={blocked}>
        {adjusting && (
          <div className="flex flex-col gap-3 rounded-xl border p-4 text-sm">
            <p className="font-medium">{t("planQuestion")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={wantsPlan === true ? "default" : "outline"} aria-pressed={wantsPlan === true}
                onClick={() => choosePlan(true)}>
                {t("planYes")}
              </Button>
              <Button type="button" size="sm" variant={wantsPlan === false ? "default" : "outline"} aria-pressed={wantsPlan === false}
                onClick={() => choosePlan(false)}>
                {t("planNo")}
              </Button>
            </div>
            {wantsPlan === false && <p className="text-muted-foreground">{t("planNoHint")}</p>}
            {withPlan && draft === "busy" && (
              <p className="text-muted-foreground flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {compliance("draftRunning")}
              </p>
            )}
            {withPlan && draft === "failed" && (
              <div className="flex flex-wrap items-center gap-2">
                <Notice tone="error">{compliance("draftFailed")}</Notice>
                <Button type="button" size="sm" variant="outline" onClick={onDraft}>{t("retryDraft")}</Button>
              </div>
            )}
            {withPlan && solutions && (
              <section className="flex flex-col gap-4 border-t pt-3">
                <header className="flex items-center justify-between gap-2">
                  <h4 className="font-semibold">{t("draft")}</h4>
                  <Button type="button" variant="ghost" size="sm" onClick={() => {
                    setWantsPlan(null);
                    setApproved(false);
                    onDiscard();
                  }}>
                    {t("discard")}
                  </Button>
                </header>
                {!hasSolutions && <p>{t("noGaps")}</p>}
                {!editing && solutions.map((item) => (
                  <div key={item.recommendation_id} className="flex flex-col gap-1 border-t pt-3">
                    <p dir="auto" className="font-semibold">{item.action}</p>
                    <p dir="auto">{item.rationale}</p>
                  </div>
                ))}
                {followUp.length > 0 && (
                  <div>
                    <h5 className="font-semibold">{labels.title} ({followUp.length})</h5>
                    <ul className="mt-2 flex list-disc flex-col gap-2 ps-5">
                      {followUp.map((item) => (
                        <li key={item.requirementId}>
                          <p dir="auto">{item.requirement}</p>
                          {item.evidenceDocuments.length > 0 && <p>{item.evidenceDocuments.map((doc) => documentLabel(doc)).join(" · ")} — {labels.evidence}</p>}
                          {item.manualReview && <p>{labels.manual}</p>}
                          {item.confirmSource && <p>{labels.grounding}</p>}
                          {item.decisionDocuments.length > 0 && <p>{item.decisionDocuments.map((doc) => documentLabel(doc)).join(" · ")} — {labels.decision}</p>}
                          {item.confirmationDocuments.length > 0 && <p>{item.confirmationDocuments.map((doc) => documentLabel(doc)).join(" · ")} — {labels.confirmation}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {editing && solutions.map((item, i) => (
                  <div key={item.recommendation_id} className="flex flex-col gap-2 border-t pt-3">
                    {(["action", "rationale"] as const).map((field) => (
                      <div key={field} className="flex flex-col gap-1">
                        <Label htmlFor={`${item.recommendation_id}-${field}`}>{i + 1}. {t(field)}</Label>
                        <Textarea
                          id={`${item.recommendation_id}-${field}`}
                          dir="auto"
                          value={item[field]}
                          onChange={(event) =>
                            onEdit(solutions.map((other, j) => (j === i ? { ...other, [field]: event.target.value } : other)))
                          }
                        />
                      </div>
                    ))}
                  </div>
                ))}
                {editing && hasSolutions && (
                  <div className="flex flex-col gap-1 border-t pt-3">
                    <Label htmlFor={`${analysisId}-summary`}>{t("summary")}</Label>
                    <Textarea id={`${analysisId}-summary`} dir="auto" value={summary} onChange={(event) => setSummary(event.target.value)} />
                  </div>
                )}
                {hasSolutions && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" aria-pressed={editing} onClick={() => {
                      setApproved(false);
                      setPdf(null);
                      setEditing(!editing);
                    }}>
                      {editing ? <Check aria-hidden /> : <Pencil aria-hidden />}
                      {t(editing ? "doneEditing" : "edit")}
                    </Button>
                    {!approved && (
                      <Button type="button" size="sm" disabled={editing} onClick={() => setApproved(true)}>
                        <FileText aria-hidden />
                        {t("approvePlan")}
                      </Button>
                    )}
                  </div>
                )}
                {hasSolutions && !approved && <p className="text-muted-foreground">{t("approveFirst")}</p>}
                {plan && (
                  <div className="flex flex-wrap items-center gap-4 rounded-xl border p-3">
                    <FileText aria-hidden className="size-4" />
                    <span className="font-medium">{t("file", { version })}</span>
                    {ready?.url ? (
                      <>
                        <a className="underline" href={ready.url} target="_blank" rel="noreferrer">{compliance("view")}</a>
                        <a className="underline" href={ready.url} download={`solutions-v${version}.pdf`}>{compliance("download")}</a>
                      </>
                    ) : ready ? (
                      <span role="alert" className="text-destructive">{t("fileFailed")}</span>
                    ) : (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
        <label className="flex flex-col gap-1 text-sm">
          {t("attachment")}
          <input type="file" accept=".pdf,.png,.jpg" onChange={(event) => setAttachment(event.target.files?.[0] ?? null)} />
        </label>
      </DecisionForm>
      {saved && <Notice tone="pending" title={t("sent")}>{t("sentBody")}</Notice>}
    </div>
  );
}
