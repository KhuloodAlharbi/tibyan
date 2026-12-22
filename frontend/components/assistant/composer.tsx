"use client";

import type { RegulationOption } from "@backend/assistant/types";
import { requestConfig } from "@backend/config/requests";
import { fileProblem } from "@backend/requests/schema";
import {
  ArrowUp,
  BookOpen,
  ClipboardList,
  FileText,
  type LucideIcon,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { AUTH_PRIMARY } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useDocumentLabel } from "@/lib/document-label";
import { cn } from "@/lib/utils";

import { RegulationMenu, RequestMenu, type RequestOption } from "./scope-menu";

const ACCEPT = requestConfig.files.extensions.map((e) => `.${e}`).join(",");

export type ScopeMenuName = "request" | "regulations";

/**
 * The question box, with everything the question is sent with: a document, a
 * request and the regulations to search.
 */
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
  draft,
  onDraft,
  menu,
  onMenu,
  requests,
  regulations,
  regulationIds,
  onRequest,
  onRegulations,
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
  draft: string;
  onDraft: (draft: string) => void;
  /** The open menu */
  menu: ScopeMenuName | null;
  onMenu: (menu: ScopeMenuName | null) => void;
  requests: RequestOption[];
  regulations: RegulationOption[];
  /** Null searches all of them */
  regulationIds: string[] | null;
  onRequest: (id: string | null) => void;
  onRegulations: (ids: string[] | null) => void;
}) {
  const t = useTranslations("assistant.composer");
  const errors = useTranslations("requests.files.errors");
  const documentLabel = useDocumentLabel();
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // A click elsewhere closes the menu.
  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (!formRef.current?.contains(event.target as Node)) onMenu(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu, onMenu]);

  const toggle = (name: ScopeMenuName) => onMenu(menu === name ? null : name);
  const closeMenu = () => {
    onMenu(null);
    fieldRef.current?.focus();
  };

  function send() {
    const question = draft.trim();
    if (!question || busy || disabled) return;
    onDraft("");
    onMenu(null);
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
      ref={formRef}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menu) closeMenu();
      }}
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
        "section-light bg-card focus-within:border-brand-teal focus-within:ring-brand-teal/25 relative flex flex-col gap-2 rounded-2xl border p-2.5 shadow-lg ring-4 ring-transparent transition-[border-color,box-shadow,background-color]",
        dragging && "border-brand-teal bg-compliant-tint",
      )}
    >
      {menu === "request" && (
        <RequestMenu
          requests={requests}
          selected={request?.id ?? null}
          onSelect={(id) => {
            onRequest(id);
            closeMenu();
          }}
        />
      )}
      {menu === "regulations" && (
        <RegulationMenu
          regulations={regulations}
          selected={regulationIds}
          onSelect={onRegulations}
        />
      )}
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
      <Textarea
        ref={fieldRef}
        value={draft}
        rows={1}
        maxLength={2000}
        // Empty, the field follows the page (the placeholder starts on the
        // right in Arabic); with text, it follows what was typed.
        dir={draft ? "auto" : undefined}
        aria-label={t("field")}
        placeholder={t("placeholder")}
        onFocus={() => onMenu(null)}
        onChange={(event) => onDraft(event.target.value)}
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
        className="field-sizing-content max-h-40 min-h-11 resize-none border-0 bg-transparent px-2 py-2.5 text-base shadow-none focus-visible:ring-0"
      />
      <div className="flex items-center gap-1">
        {attachable && (
          <>
            <Tool
              icon={Paperclip}
              label={t("attach")}
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            />
            <Tool
              icon={ClipboardList}
              label={t("request")}
              open={menu === "request"}
              on={request !== null}
              disabled={busy || requests.length === 0}
              onClick={() => toggle("request")}
            />
            <Tool
              icon={BookOpen}
              label={
                regulationIds
                  ? t("someRegulations", { count: regulationIds.length })
                  : t("allRegulations")
              }
              open={menu === "regulations"}
              on={regulationIds !== null}
              disabled={busy || regulations.length === 0}
              onClick={() => toggle("regulations")}
            />
          </>
        )}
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
        {busy ? (
          <Button
            key="stop"
            type="button"
            size="icon"
            aria-label={t("stop")}
            onClick={onStop}
            className={cn(AUTH_PRIMARY, "ms-auto size-10 rounded-xl")}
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
            className="bg-brand text-brand-foreground hover:bg-brand/85 disabled:bg-secondary disabled:text-muted-foreground ms-auto size-10 rounded-xl bg-none shadow-none disabled:opacity-100"
          >
            <ArrowUp className="size-5!" aria-hidden />
          </Button>
        )}
      </div>
    </form>
  );
}

/** One of the choices under the question. Narrow boxes show its icon only. */
function Tool({
  icon: Icon,
  label,
  open,
  on = false,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  /** Only for a button that opens a menu */
  open?: boolean;
  on?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-haspopup={open === undefined ? undefined : "dialog"}
      aria-expanded={open}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "hover:bg-muted hover:text-foreground focus-visible:ring-ring/40 flex h-10 min-w-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-default disabled:opacity-50",
        on
          ? "bg-compliant-tint text-compliant-foreground"
          : open
            ? "bg-muted text-foreground"
            : "text-muted-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="hidden whitespace-nowrap @min-[26rem]:inline">
        {label}
      </span>
    </button>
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
