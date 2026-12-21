"use client";

import { requestConfig } from "@backend/config/requests";
import { fileProblem } from "@backend/requests/schema";
import {
  ArrowUp,
  ClipboardList,
  FileText,
  type LucideIcon,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { AUTH_PRIMARY } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useDocumentLabel } from "@/lib/document-label";
import { cn } from "@/lib/utils";

const ACCEPT = requestConfig.files.extensions.map((e) => `.${e}`).join(",");

/** The question box, with one document attached to the conversation. */
export function Composer({
  busy,
  disabled,
  file,
  request,
  documents,
  onSend,
  onStop,
  onAttach,
  onRemoveRequest,
  onRemoveDocument,
  attachable = true,
}: {
  busy: boolean;
  disabled: boolean;
  file: File | null;
  request: { id: string; title: string } | null;
  /** Its documents in the chat, like "REQ-035/contract" */
  documents: string[];
  onSend: (question: string) => void;
  onStop: () => void;
  onAttach: (file: File | null) => void;
  onRemoveRequest: () => void;
  onRemoveDocument: (ref: string) => void;
  /** False in a compliance conversation: no uploads */
  attachable?: boolean;
}) {
  const t = useTranslations("assistant.composer");
  const errors = useTranslations("requests.files.errors");
  const documentLabel = useDocumentLabel();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function send() {
    const question = draft.trim();
    if (!question || busy || disabled) return;
    setDraft("");
    onSend(question);
  }

  function attach(next: File | undefined) {
    if (!next || !attachable) return;
    const issue = fileProblem({
      key: "attachment",
      name: next.name,
      size: next.size,
      type: next.type,
    });
    setProblem(issue ? errors(issue, { name: next.name }) : null);
    if (!issue) onAttach(next);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        attach(event.dataTransfer.files[0]);
      }}
      className={cn(
        "section-light bg-card focus-within:border-brand-teal flex flex-col gap-2 rounded-2xl border p-2 shadow-md transition-colors",
        dragging && "border-brand-teal bg-compliant-tint",
      )}
    >
      {(request || file) && (
        <ul className="flex flex-wrap gap-1.5">
          {request && (
            <Chip
              icon={ClipboardList}
              className="bg-compliant-tint text-compliant-foreground"
              disabled={busy}
              removeLabel={t("remove", { name: request.id })}
              onRemove={onRemoveRequest}
            >
              <bdi dir="ltr">{request.id}</bdi>
              {request.title && (
                <>
                  {" · "}
                  <bdi>{request.title}</bdi>
                </>
              )}
            </Chip>
          )}
          {documents.map((ref) => {
            const name = documentLabel(ref.split("/")[1]);
            return (
              <Chip
                key={ref}
                icon={FileText}
                disabled={busy}
                removeLabel={t("remove", { name })}
                onRemove={() => onRemoveDocument(ref)}
              >
                {name}
              </Chip>
            );
          })}
          {file && (
            <Chip
              icon={FileText}
              disabled={busy}
              removeLabel={t("remove", { name: file.name })}
              onRemove={() => onAttach(null)}
            >
              <bdi>{file.name}</bdi>
            </Chip>
          )}
        </ul>
      )}
      {problem && (
        <p role="alert" className="text-destructive px-2 text-sm">
          {problem}
        </p>
      )}
      <div className="flex items-end gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("size-11", !attachable && "hidden")}
          disabled={busy}
          aria-label={t("attach")}
          title={t("attach")}
          onClick={() => inputRef.current?.click()}
        >
          <Paperclip aria-hidden />
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(event) => {
            attach(event.target.files?.[0]);
            // Allow picking the same file again after removing it.
            event.target.value = "";
          }}
        />
        <Textarea
          value={draft}
          rows={1}
          maxLength={2000}
          // Empty, the field follows the page (the placeholder starts on the
          // right in Arabic); with text, it follows what was typed.
          dir={draft ? "auto" : undefined}
          aria-label={t("field")}
          placeholder={t("placeholder")}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              send();
            }
          }}
          className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none border-0 bg-transparent px-2 py-2.5 text-base shadow-none focus-visible:ring-0"
        />
        {busy ? (
          <Button
            key="stop"
            type="button"
            size="icon"
            aria-label={t("stop")}
            onClick={onStop}
            className={cn(AUTH_PRIMARY, "size-11 rounded-xl")}
          >
            <Square className="fill-current" aria-hidden />
          </Button>
        ) : (
          <Button
            key="send"
            type="submit"
            size="icon"
            disabled={disabled || !draft.trim()}
            aria-label={t("send")}
            className={cn(AUTH_PRIMARY, "size-11 rounded-xl")}
          >
            <ArrowUp aria-hidden />
          </Button>
        )}
      </div>
    </form>
  );
}

/** Something the question is sent with, and a button to take it out. */
function Chip({
  icon: Icon,
  removeLabel,
  disabled,
  onRemove,
  className,
  children,
}: {
  icon: LucideIcon;
  removeLabel: string;
  disabled: boolean;
  onRemove: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <li
      className={cn(
        "bg-secondary flex min-w-0 items-center gap-2 rounded-lg py-1 ps-3 pe-1 text-sm",
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="max-w-60 truncate font-medium">{children}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        disabled={disabled}
        aria-label={removeLabel}
        onClick={onRemove}
      >
        <X aria-hidden />
      </Button>
    </li>
  );
}
