"use client";

import {
  type Decision,
  type DecisionInput,
  type DecisionResult,
  DECISIONS,
  NOTE_MAX,
} from "@backend/requests/decision";
import { decideAction } from "@backend/requests/review-actions";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useRef, useState, useTransition } from "react";

import { AUTH_PRIMARY, Notice } from "@/components/auth/auth-ui";
import { Approved, Gap, Revision } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";

const OPTIONS = {
  compliant: { key: "approve", Icon: Approved },
  "needs-review": { key: "adjust", Icon: Revision },
  "non-compliant": { key: "reject", Icon: Gap },
} as const satisfies Record<Decision, { key: string; Icon: typeof Approved }>;

type Problem = Extract<DecisionResult, { ok: false }>["reason"];

/** The officer approves, rejects or sends back one request. */
export function DecisionForm({
  requestId,
  send = decideAction,
  onDecisionChange,
  blocked = false,
  children,
}: {
  requestId: string;
  /** Replaces the plain decision, to send files with it */
  send?: (input: DecisionInput) => Promise<DecisionResult>;
  /** Told the chosen option, so the caller can offer what goes with it */
  onDecisionChange?: (decision: Decision | null) => void;
  /** The caller's step for this decision is not finished yet */
  blocked?: boolean;
  /** Shown with the chosen decision, before the save button */
  children?: ReactNode;
}) {
  const t = useTranslations("officer.decision");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [noteMissing, setNoteMissing] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, startSaving] = useTransition();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const noteNeeded = decision !== null && decision !== "compliant";

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!decision || saving || blocked) return;
    if (noteNeeded && !note.trim()) {
      setNoteMissing(true);
      noteRef.current?.focus();
      return;
    }
    setProblem(null);
    startSaving(async () => {
      const result = await send({ requestId, decision, note }).catch(
        () => ({ ok: false, reason: "storage" }) as const,
      );
      if (!result.ok) return setProblem(result.reason);
      // After "needs adjustment" the form stays, ready for the next decision.
      setDecision(null);
      onDecisionChange?.(null);
      setNote("");
    });
  }

  return (
    <form
      onSubmit={save}
      className="bg-card border-border flex flex-col gap-5 rounded-2xl border p-6 sm:p-8"
    >
      <h2 id="decision-title" className="text-lg font-semibold">
        {t("title")}
      </h2>
      <RadioGroup
        aria-labelledby="decision-title"
        value={decision ?? ""}
        onValueChange={(value) => {
          setDecision(value as Decision);
          onDecisionChange?.(value as Decision);
          setNoteMissing(false);
        }}
        disabled={saving}
        className="sm:grid-cols-3"
      >
        {DECISIONS.map((value) => {
          const { key, Icon } = OPTIONS[value];
          return (
            <RadioGroupItem
              key={value}
              value={value}
              className="border-border hover:bg-muted data-[state=checked]:border-primary data-[state=checked]:bg-secondary flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-start text-sm font-semibold transition-colors"
            >
              <Icon className="size-6 shrink-0" label={null} />
              {t(`options.${key}`)}
            </RadioGroupItem>
          );
        })}
      </RadioGroup>

      {decision && (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="decision-note">
              {t(noteNeeded ? "note" : "noteOptional")}
            </Label>
            <Textarea
              id="decision-note"
              ref={noteRef}
              dir="auto"
              value={note}
              maxLength={NOTE_MAX}
              disabled={saving}
              onChange={(event) => {
                setNote(event.target.value);
                setNoteMissing(false);
              }}
              aria-invalid={noteMissing}
              aria-describedby="decision-note-hint"
            />
            <p
              id="decision-note-hint"
              role={noteMissing ? "alert" : undefined}
              className={
                noteMissing
                  ? "text-destructive text-sm"
                  : "text-muted-foreground text-sm"
              }
            >
              {t(noteMissing ? "noteMissing" : "noteHint")}
            </p>
          </div>
          {children}
          <div className="flex flex-wrap items-center gap-4">
            <Button
              type="submit"
              size="lg"
              disabled={saving || blocked}
              className={AUTH_PRIMARY}
            >
              {saving && <Loader2 className="animate-spin" aria-hidden />}
              {t(saving ? "saving" : "save")}
            </Button>
            {decision !== "needs-review" && (
              <p className="text-muted-foreground text-sm">{t("final")}</p>
            )}
          </div>
        </>
      )}
      {problem && (
        <Notice tone="error">
          {t(problem === "closed" ? "closed" : "failed")}
        </Notice>
      )}
    </form>
  );
}
