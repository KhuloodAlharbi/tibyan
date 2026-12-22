"use client";

import type { ChatSummary } from "@backend/assistant/chat-schema";
import type {
  AssistantSource,
  DocumentHighlight,
  RegulationOption,
} from "@backend/assistant/types";
import { FileText, PanelLeft, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { CheckCite, DataPattern } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import Glow from "@/components/ui/glow";
import type { Locale } from "@/i18n/routing";
import { useConversations } from "@/lib/assistant/use-conversations";
import { cn } from "@/lib/utils";

import type { Marker } from "./answer-text";
import { Composer } from "./composer";
import {
  ConversationSidebar,
  type RequestOption,
} from "./conversation-sidebar";
import { DocumentView } from "./document-view";
import { RequestDocuments, RequestDocumentView } from "./request-documents";
import { SourceList } from "./source-list";
import { TurnView } from "./turn-view";

/** The file attached by hand, among the documents that can be viewed */
const ATTACHED = "attached";
const NONE: DocumentHighlight[] = [];

interface Props {
  /** False until ASSISTANT_API_URL is set */
  connected: boolean;
  chats: ChatSummary[];
  requests: RequestOption[];
  regulations: RegulationOption[];
}

/**
 * Three panels: conversations and search settings, the chat, and the
 * evidence. Narrow screens show the chat, with the other two a tap away.
 */
export function AssistantWorkspace({
  connected,
  chats,
  requests,
  regulations,
}: Props) {
  const t = useTranslations("assistant");
  const locale = useLocale() as Locale;
  const chat = useConversations(chats, locale);
  const { active, turns, busy, file } = chat;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Narrow screens only: which of the two is on show.
  const [view, setView] = useState<"chat" | "evidence">("chat");
  const [tab, setTab] = useState<"sources" | "document">("sources");
  const [opened, setOpened] = useState<{
    turnId: string;
    marker: Marker | null;
  } | null>(null);
  const [viewing, setViewing] = useState<{
    chatId: string;
    document: string;
  } | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);

  // The answer whose evidence is on show: the one clicked, or the last.
  const last = turns.at(-1);
  const shown = turns.find((x) => x.id === opened?.turnId) ?? last;
  const marker = shown?.id === opened?.turnId ? (opened?.marker ?? null) : null;
  const sources = shown?.sources ?? [];
  const openSource =
    marker?.kind === "source" ? (sources[marker.index]?.chunk_id ?? null) : null;
  const highlights = shown?.highlights ?? [];
  // Highlights only fit the file they were made for.
  const fileMatches = file !== null && shown?.fileName === file.name;
  const selectedHighlight =
    marker?.kind === "highlight" ? marker.index : null;
  const request = active.requestId
    ? {
        id: active.requestId,
        title: requests.find((r) => r.id === active.requestId)?.title ?? "",
      }
    : null;
  // The document on show: the one opened, or the first one in the chat.
  const viewed =
    viewing?.chatId === active.id &&
    (viewing.document !== ATTACHED || file !== null)
      ? viewing.document
      : (active.documents[0] ?? (file ? ATTACHED : null));
  const openDocument = (document: string) =>
    setViewing({ chatId: active.id, document });

  // Follow the answer as it grows, unless the user has scrolled up.
  useEffect(() => {
    const thread = threadRef.current;
    if (thread && followRef.current) thread.scrollTop = thread.scrollHeight;
  }, [turns]);

  function show(turnId: string, next: Marker | null) {
    setOpened({ turnId, marker: next });
    if (!next) return;
    if (next.kind === "highlight") {
      const part = turns.find((x) => x.id === turnId)?.highlights[next.index];
      if (part) openDocument(part.document ?? ATTACHED);
    }
    setTab(next.kind === "source" ? "sources" : "document");
    setView("evidence");
  }

  const selectHighlight = (index: number) => {
    if (shown) show(shown.id, { kind: "highlight", index });
  };

  function openSourceById(chunkId: string | null) {
    if (chunkId === null) {
      if (shown) setOpened({ turnId: shown.id, marker: null });
      return;
    }
    const owner = [shown, ...turns].find((x) =>
      x?.sources.some((s) => s.chunk_id === chunkId),
    );
    if (!owner) return;
    show(owner.id, {
      kind: "source",
      index: owner.sources.findIndex((s) => s.chunk_id === chunkId),
    });
  }

  useEffect(() => {
    if (openSource) {
      document
        .getElementById(`source-${openSource}`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [openSource]);

  function ask(run: () => void) {
    followRef.current = true;
    setOpened(null);
    setView("chat");
    setTab(file || active.documents.length ? "document" : "sources");
    run();
  }

  return (
    <div className="@container">
      <div className="bg-background relative flex h-[calc(100svh-4rem)] overflow-hidden">
        {sidebarOpen && (
          <div
            aria-hidden
            onClick={() => setSidebarOpen(false)}
            className="bg-primary/40 absolute inset-0 z-10 @6xl:hidden"
          />
        )}
        <aside
          aria-label={t("sidebar.label")}
          className={cn(
            "bg-card w-72 shrink-0 overflow-y-auto border-e @6xl:static @6xl:block @6xl:w-60",
            sidebarOpen
              ? "absolute inset-y-0 start-0 z-20 shadow-xl @6xl:shadow-none"
              : "hidden",
          )}
        >
          <Button
            variant="ghost"
            className="m-2 mb-0 @6xl:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <X aria-hidden />
            {t("sidebar.close")}
          </Button>
          <ConversationSidebar
            chat={chat}
            requests={requests}
            regulations={regulations}
            onRequest={(requestId) => {
              chat.setScope({ requestId });
              setViewing(null);
              setTab(requestId ? "document" : "sources");
              if (requestId) {
                setSidebarOpen(false);
                setView("evidence");
              }
            }}
            onPick={() => {
              setSidebarOpen(false);
              setOpened(null);
              setView("chat");
              followRef.current = true;
            }}
          />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b px-3 py-2 @6xl:hidden">
            <Button
              variant="ghost"
              size="sm"
              className="h-10"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen(true)}
            >
              <PanelLeft className="rtl:rotate-180" aria-hidden />
              {t("sidebar.conversations")}
            </Button>
            <Segments
              className="ms-auto @3xl:hidden"
              label={t("viewLabel")}
              value={view}
              onChange={setView}
              options={[
                { value: "chat", label: t("chat") },
                { value: "evidence", label: t("evidence") },
              ]}
            />
          </div>

          <div className="flex min-h-0 flex-1">
            <section
              aria-label={t("chat")}
              className={cn(
                "section-navy relative min-w-0 flex-1 flex-col @3xl:flex",
                view === "chat" ? "flex" : "hidden",
              )}
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <DataPattern
                  tone="navy"
                  background
                  className="absolute inset-0 h-full w-full"
                />
                <Glow variant="bottom" />
              </div>
              <div
                ref={threadRef}
                onScroll={(event) => {
                  const el = event.currentTarget;
                  followRef.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                }}
                className="relative flex-1 [scrollbar-color:rgb(255_255_255/0.3)_transparent] overflow-y-auto px-4 py-6 @3xl:px-6"
              >
                <div className="mx-auto flex min-h-full max-w-2xl flex-col gap-8">
                  {!connected && (
                    <Notice tone="pending" title={t("setup.title")}>
                      {t.rich("setup.body", {
                        code: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
                      })}
                    </Notice>
                  )}
                  {chat.problem && (
                    <Notice tone="error">{t(`problem.${chat.problem}`)}</Notice>
                  )}
                  {!active.turns ? (
                    chat.problem !== "load" && (
                      <p className="text-muted-foreground m-auto text-sm">
                        {t("loading")}
                      </p>
                    )
                  ) : turns.length === 0 ? (
                    <div className="m-auto flex flex-col items-center gap-4 py-8 text-center">
                      <CheckCite
                        tone="navy"
                        className="h-auto w-56"
                        label={null}
                      />
                      <h1 className="tb-headline text-3xl font-semibold tracking-tight text-balance">
                        {t("title")}
                      </h1>
                      <p className="text-muted-foreground max-w-md text-balance">
                        {t("description")}
                      </p>
                    </div>
                  ) : (
                    <h1 className="sr-only">{t("metaTitle")}</h1>
                  )}
                  {turns.map((turn) => (
                    <TurnView
                      key={turn.id}
                      turn={turn}
                      selected={turn.id === shown?.id ? marker : null}
                      onSelect={(next) => show(turn.id, next)}
                      onRetry={
                        turn === last && !busy
                          ? () => ask(chat.retry)
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>
              <p role="status" className="sr-only">
                {last?.status === "done" ? t("answer.ready") : ""}
              </p>
              <div className="relative px-4 pb-4 @3xl:px-6">
                <div className="mx-auto max-w-2xl">
                  <Composer
                    key={active.id}
                    busy={busy}
                    disabled={!active.turns}
                    file={file}
                    request={request}
                    documents={active.documents}
                    onRemoveRequest={() => {
                      chat.setScope({ requestId: null });
                      setViewing(null);
                    }}
                    onRemoveDocument={(ref) => chat.setDocument(ref, false)}
                    onSend={(question) => ask(() => chat.send(question))}
                    onStop={chat.stop}
                    onAttach={(next) => {
                      chat.attach(next);
                      if (next) openDocument(ATTACHED);
                      setTab(next ? "document" : "sources");
                    }}
                  />
                </div>
              </div>
            </section>

            <aside
              aria-label={t("evidence")}
              className={cn(
                "bg-card w-full shrink-0 flex-col @3xl:flex @3xl:w-80 @3xl:border-s @5xl:w-96",
                view === "evidence" ? "flex" : "hidden",
              )}
            >
              <div className="border-b p-3">
                <Segments
                  className="w-full"
                  label={t("evidence")}
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "sources", label: t("tabs.sources") },
                    { value: "document", label: t("tabs.document") },
                  ]}
                />
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {tab === "sources" ? (
                  sources.length > 0 ? (
                    <SourceList
                      sources={sources}
                      selected={openSource}
                      onSelect={openSourceById}
                    />
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {t("noSources")}
                    </p>
                  )
                ) : (
                  <div className="flex flex-col gap-5">
                    {request && (
                      <RequestDocuments
                        key={request.id}
                        requestId={request.id}
                        used={active.documents}
                        viewed={viewed}
                        disabled={busy}
                        onUse={(ref, use) => {
                          chat.setDocument(ref, use);
                          if (use) openDocument(ref);
                        }}
                        onView={openDocument}
                      />
                    )}
                    {file && viewed !== ATTACHED && (
                      <Button
                        variant="outline"
                        className="justify-start"
                        onClick={() => openDocument(ATTACHED)}
                      >
                        <FileText aria-hidden />
                        <bdi className="truncate">{file.name}</bdi>
                      </Button>
                    )}
                    {viewed === ATTACHED && file ? (
                      <DocumentView
                        key={`${file.name}-${file.lastModified}-${file.size}`}
                        file={file}
                        highlights={fileMatches ? highlights : NONE}
                        selected={selectedHighlight}
                        onSelect={selectHighlight}
                      />
                    ) : viewed && viewed !== ATTACHED ? (
                      <RequestDocumentView
                        key={viewed}
                        documentRef={viewed}
                        highlights={highlights}
                        selected={selectedHighlight}
                        onSelect={selectHighlight}
                      />
                    ) : (
                      (!request || shown?.fileName) && (
                        <p className="text-muted-foreground text-sm">
                          {shown?.fileName
                            ? t("document.attachAgain", {
                                name: shown.fileName,
                              })
                            : t("document.none")}
                        </p>
                      )
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}

function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("bg-secondary flex gap-1 rounded-lg p-1", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "focus-visible:ring-ring/40 min-h-9 flex-1 cursor-pointer rounded-md px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]",
            option.value === value
              ? "bg-background text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
