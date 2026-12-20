"use client";

import type {
  DocumentHighlight,
  DocumentOption,
} from "@backend/assistant/types";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { Checkbox } from "@/components/ui/checkbox";
import { useDocumentLabel } from "@/lib/document-label";
import { cn } from "@/lib/utils";

import { DocumentView } from "./document-view";

/**
 * The chosen request's documents: tick one to use it in the chat, select its
 * name to read it. Give it the request's ID as `key`.
 */
export function RequestDocuments({
  requestId,
  used,
  viewed,
  disabled,
  onUse,
  onView,
}: {
  requestId: string;
  /** Documents in the chat, like "REQ-035/contract" */
  used: string[];
  viewed: string | null;
  disabled: boolean;
  onUse: (ref: string, use: boolean) => void;
  onView: (ref: string) => void;
}) {
  const t = useTranslations("assistant.requestDocuments");
  const label = useDocumentLabel();
  const id = useId();
  const [documents, setDocuments] = useState<
    DocumentOption[] | "failed" | null
  >(null);

  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/requests/${requestId}/documents`, { signal: stop.signal })
      .then((response) => {
        if (!response.ok) throw new Error("refused");
        return response.json() as Promise<DocumentOption[]>;
      })
      .then(setDocuments)
      .catch(() => !stop.signal.aborted && setDocuments("failed"));
    return () => stop.abort();
  }, [requestId]);

  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-sm font-semibold">
        {t.rich("title", {
          id: requestId,
          ltr: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
        })}
      </h2>
      {documents === null ? (
        <p role="status" className="text-muted-foreground text-sm">
          {t("loading")}
        </p>
      ) : documents === "failed" ? (
        <Notice tone="error">{t("failed")}</Notice>
      ) : documents.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("empty")}</p>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">{t("hint")}</p>
          <ul className="flex flex-col gap-1.5">
            {documents.map(({ slot }) => {
              const ref = `${requestId}/${slot}`;
              const name = label(slot);
              return (
                <li
                  key={slot}
                  className={cn(
                    "flex items-center gap-1 rounded-lg border ps-3 transition-colors",
                    used.includes(ref) && "border-brand-teal bg-compliant-tint",
                  )}
                >
                  <Checkbox
                    checked={used.includes(ref)}
                    disabled={disabled}
                    aria-label={t("use", { name })}
                    onCheckedChange={(checked) => onUse(ref, checked === true)}
                  />
                  <button
                    type="button"
                    aria-pressed={viewed === ref}
                    onClick={() => onView(ref)}
                    className={cn(
                      "focus-visible:ring-ring/40 flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2 text-start text-sm outline-none focus-visible:ring-[3px]",
                      viewed === ref
                        ? "font-semibold"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <FileText className="size-4 shrink-0" aria-hidden />
                    <span className="truncate">{name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** One of the request's documents. Give it the document as `key`. */
export function RequestDocumentView({
  documentRef,
  highlights,
  selected,
  onSelect,
}: {
  documentRef: string;
  highlights: DocumentHighlight[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const t = useTranslations("assistant.requestDocuments");
  const label = useDocumentLabel();
  const [file, setFile] = useState<File | "failed" | null>(null);
  const [requestId, slot] = documentRef.split("/");

  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/requests/${requestId}/documents/${slot}/file`, {
      signal: stop.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("refused");
        const blob = await response.blob();
        setFile(new File([blob], slot, { type: blob.type }));
      })
      .catch(() => !stop.signal.aborted && setFile("failed"));
    return () => stop.abort();
  }, [requestId, slot]);

  if (file === "failed") return <Notice tone="error">{t("cantOpen")}</Notice>;
  if (!file) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {t("opening")}
      </p>
    );
  }
  return (
    <DocumentView
      file={file}
      name={label(slot)}
      documentRef={documentRef}
      highlights={highlights}
      selected={selected}
      onSelect={onSelect}
    />
  );
}
