"use client";

import type { Recommendation } from "@backend/compliance-agent/schemas";
import type { DecisionInput, DecisionResult } from "@backend/requests/decision";
import { Check, FileText, Loader2, Pencil, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { AUTH_PRIMARY, Notice } from "@/components/auth/auth-ui";
import { DecisionForm } from "@/components/requests/decision-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** The officer reads the draft, edits it if needed, then sends the formal response. */
export function ResponsePanel({
  requestId,
  analysisId,
  version,
  draft,
  onEdit,
  onDiscard,
}: {
  requestId: string;
  analysisId: string;
  version: number;
  /** Kept in the page only: gone on reload, saved only when submitted */
  draft?: Recommendation[];
  onEdit: (next: Recommendation[]) => void;
  onDiscard: () => void;
}) {
  const t = useTranslations("assistant.compliance.response");
  const compliance = useTranslations("assistant.compliance");
  const [summary, setSummary] = useState(() => t("defaultSummary", { version }));
  const [attachment, setAttachment] = useState<File | null>(null);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  // One ID per distinct content, so sending the same thing again is harmless.
  const command = useRef({ content: "", id: "" });
  const hasSolutions = Boolean(draft?.length);
  // The draft's PDF, remade after each round of editing.
  const [pdf, setPdf] = useState<{ plan: string; url: string | null } | null>(null);
  const plan = hasSolutions && !editing ? JSON.stringify({ summary, recommendations: draft }) : null;
  const ready = pdf?.plan === plan ? pdf : null;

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

  async function send(input: DecisionInput): Promise<DecisionResult> {
    setSaved(false);
    const reviewedPlan = draft?.length ? { summary, recommendations: draft } : undefined;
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
    return result;
  }

  return (
    <div className="section-light flex flex-col gap-4">
      {draft && (
        <section className="bg-card flex flex-col gap-4 rounded-2xl border px-5 py-5">
          <header className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">{t("draft")}</h4>
            <Button variant="ghost" size="sm" onClick={onDiscard}>{t("discard")}</Button>
          </header>
          {draft.length === 0 && <p className="text-sm">{t("noGaps")}</p>}
          {editing && draft.map((item, i) => (
            <div key={item.recommendation_id} className="flex flex-col gap-2 border-t pt-3 text-sm">
              {(["action", "rationale"] as const).map((field) => (
                <div key={field} className="flex flex-col gap-1">
                  <Label htmlFor={`${item.recommendation_id}-${field}`}>{i + 1}. {t(field)}</Label>
                  <Textarea
                    id={`${item.recommendation_id}-${field}`}
                    dir="auto"
                    value={item[field]}
                    onChange={(event) =>
                      onEdit(draft.map((other, j) => (j === i ? { ...other, [field]: event.target.value } : other)))
                    }
                  />
                </div>
              ))}
            </div>
          ))}
          {editing && hasSolutions && (
            <div className="flex flex-col gap-1 border-t pt-3 text-sm">
              <Label htmlFor={`${analysisId}-summary`}>{t("summary")}</Label>
              <Textarea id={`${analysisId}-summary`} dir="auto" value={summary} onChange={(event) => setSummary(event.target.value)} />
            </div>
          )}
          {plan && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border p-3 text-sm">
              <FileText aria-hidden className="size-4" />
              <span className="font-medium">{t("file", { version })}</span>
              {ready?.url ? (
                <>
                  <a className="underline" href={ready.url} target="_blank" rel="noreferrer">{compliance("view")}</a>
                  <a className="underline" href={ready.url} download={`${requestId}-v${version}-solutions.pdf`}>{compliance("download")}</a>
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

      <div className="bg-card flex flex-wrap items-center gap-2 rounded-2xl border px-5 py-4">
        <Button size="sm" className={AUTH_PRIMARY} aria-expanded={sending} onClick={() => setSending(!sending)}>
          <Send aria-hidden />
          {compliance("respond")}
        </Button>
        {hasSolutions && (
          <Button variant="outline" size="sm" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? <Check aria-hidden /> : <Pencil aria-hidden />}
            {t(editing ? "doneEditing" : "edit")}
          </Button>
        )}
      </div>

      {sending && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            {t("attachment")}
            <input type="file" accept=".pdf,.png,.jpg" onChange={(event) => setAttachment(event.target.files?.[0] ?? null)} />
          </label>
          <DecisionForm requestId={requestId} send={send} />
        </>
      )}
      {saved && <Notice tone="pending" title={t("sent")}>{t("sentBody")}</Notice>}
    </div>
  );
}
