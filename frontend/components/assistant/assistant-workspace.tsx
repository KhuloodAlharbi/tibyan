"use client";

import type { ChatSummary } from "@backend/assistant/chat-schema";
import type {
  DocumentHighlight,
  RegulationOption,
} from "@backend/assistant/types";
import {
  ArrowDown,
  BookOpen,
  ClipboardList,
  FileText,
  PanelLeft,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { CheckCite, DataPattern } from "@/components/brand/elements";
import { DisplayText } from "@/components/typography/arabic-display";
import { Button } from "@/components/ui/button";
import Glow from "@/components/ui/glow";
import type { Locale } from "@/i18n/routing";
import { useConversations } from "@/lib/assistant/use-conversations";
import { cn } from "@/lib/utils";

import type { Marker } from "./answer-text";
import { Composer, type ScopeMenuName } from "./composer";
import { ConversationSidebar } from "./conversation-sidebar";
import { DocumentView } from "./document-view";
import { RequestDocuments, RequestDocumentView } from "./request-documents";
import type { RequestOption } from "./scope-menu";
import { SourceList } from "./source-list";
import { TurnView } from "./turn-view";

/** The file attached by hand, among the documents that can be viewed */
const ATTACHED = "attached";
const NONE: DocumentHighlight[] = [];
const STARTERS = ["documents", "approval", "data", "gaps"] as const;

interface Props {
  /** False until ASSISTANT_API_URL is set */
  connected: boolean;
  chats: ChatSummary[];
  requests: RequestOption[];
  regulations: RegulationOption[];
}

/**
 * The chat, between the conversations and the evidence. The evidence opens
 * only once there is some. Narrow screens show the chat, with the other two a
 * tap away.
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
  // By chat, so a question half written is still there on the way back.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [menu, setMenu] = useState<ScopeMenuName | null>(null);
  const [evidenceClosed, setEvidenceClosed] = useState(false);
  const [atEnd, setAtEnd] = useState(true);
  const threadRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const topRef = useRef(0);

  // The answer whose evidence is on show: the one clicked, or the last.
  const last = turns.at(-1);
  const shown = turns.find((x) => x.id === opened?.turnId) ?? last;
  const marker = shown?.id === opened?.turnId ? (opened?.marker ?? null) : null;
  const sources = shown?.sources ?? [];
  const openSource =
    marker?.kind === "source"
      ? (sources[marker.index]?.chunk_id ?? null)
      : null;
  const highlights = shown?.highlights ?? [];
  // Highlights only fit the file they were made for.
  const fileMatches = file !== null && shown?.fileName === file.name;
  const selectedHighlight = marker?.kind === "highlight" ? marker.index : null;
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
  const isEmpty = active.turns !== null && turns.length === 0;
  const hasDocument =
    request !== null ||
    file !== null ||
    turns.some((x) => x.fileName || x.documents.length > 0);
  const hasEvidence = hasDocument || turns.some((x) => x.sources.length > 0);
  const evidenceOpen = hasEvidence && !evidenceClosed;
  const onEvidence = hasEvidence && view === "evidence";
  const shownTab = hasDocument ? tab : "sources";
  const setDraft = (draft: string) =>
    setDrafts((all) => ({ ...all, [active.id]: draft }));
  const openMenu = useCallback((next: ScopeMenuName | null) => {
    setMenu(next);
  }, []);
  const openDocument = (document: string) =>
    setViewing({ chatId: active.id, document });

  // Follow the answer as it grows, or as the panels beside it move, unless the
  // user has scrolled up.
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    const follow = new ResizeObserver(() => {
      if (followRef.current) thread.scrollTop = thread.scrollHeight;
    });
    follow.observe(thread);
    follow.observe(thread.firstElementChild!);
    return () => follow.disconnect();
  }, []);

  function show(turnId: string, next: Marker | null) {
    setOpened({ turnId, marker: next });
    if (!next) return;
    if (next.kind === "highlight") {
      const part = turns.find((x) => x.id === turnId)?.highlights[next.index];
      if (part) openDocument(part.document ?? ATTACHED);
    }
    setTab(next.kind === "source" ? "sources" : "document");
    setView("evidence");
    setEvidenceClosed(false);
  }

  function chooseRequest(requestId: string | null) {
    if (requestId === active.requestId) return;
    chat.setScope({ requestId });
    setViewing(null);
    setTab(requestId ? "document" : "sources");
    if (requestId) {
      setView("evidence");
      setEvidenceClosed(false);
    }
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

  function start(key: (typeof STARTERS)[number]) {
    if (key !== "gaps") return ask(() => chat.send(t(`starters.${key}`)));
    // It needs a request first: the question waits in the box.
    setDraft(t("starters.gapsQuestion"));
    setMenu("request");
  }

  return (
    // Clipped, not hidden: showing a marked passage must not scroll the page.
    <div
      data-navy-top
      className="section-navy @container relative -mt-16 overflow-clip pt-16"
    >
      {/* One background, behind the see-through bars and the chat. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <DataPattern
          tone="navy"
          background
          className="absolute inset-0 h-full w-full"
        />
        <Glow variant="bottom" />
      </div>
      <div className="relative flex h-[calc(100svh-4rem)] overflow-clip">
        {sidebarOpen && (
          <div
            aria-hidden
            onClick={() => setSidebarOpen(false)}
            className="bg-primary/40 animate-in fade-in absolute inset-0 z-20 @6xl:hidden"
          />
        )}
        <aside
          aria-label={t("sidebar.label")}
          className={cn(
            "section-light bg-card w-72 shrink-0 flex-col border-e @6xl:static @6xl:flex @6xl:w-64",
            sidebarOpen
              ? "animate-in fade-in slide-in-from-start-8 absolute inset-y-0 start-0 z-30 flex shadow-xl duration-300 motion-reduce:animate-none @6xl:animate-none @6xl:shadow-none"
              : "hidden",
          )}
        >
          <Button
            variant="ghost"
            className="m-2 mb-0 self-start @6xl:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <X aria-hidden />
            {t("sidebar.close")}
          </Button>
          <ConversationSidebar
            chat={chat}
            onPick={() => {
              setSidebarOpen(false);
              setOpened(null);
              setMenu(null);
              setView("chat");
              setEvidenceClosed(false);
              followRef.current = true;
            }}
          />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center gap-2 px-3 @6xl:hidden">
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
            {hasEvidence && (
              <Segments
                className="ms-auto @3xl:hidden"
                navy
                label={t("viewLabel")}
                value={view}
                onChange={setView}
                options={[
                  { value: "chat", label: t("chat") },
                  { value: "evidence", label: t("evidence") },
                ]}
              />
            )}
          </div>

          <div className="flex min-h-0 flex-1">
            <section
              aria-label={t("chat")}
              className={cn(
                "relative min-w-0 flex-1 flex-col @3xl:flex",
                onEvidence ? "hidden" : "flex",
              )}
            >
              <div
                ref={threadRef}
                onScroll={(event) => {
                  const el = event.currentTarget;
                  // Only scrolling up stops it: a growing answer also moves
                  // the end away.
                  if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
                    followRef.current = true;
                  } else if (el.scrollTop < topRef.current) {
                    followRef.current = false;
                  }
                  topRef.current = el.scrollTop;
                  setAtEnd(followRef.current);
                }}
                className="relative min-h-0 flex-1 [scrollbar-color:rgb(255_255_255/0.3)_transparent] overflow-y-auto mask-[linear-gradient(to_bottom,transparent,black_0.75rem,black_calc(100%-1.25rem),transparent)] px-4 pt-6 pb-8 @3xl:px-6"
              >
                <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-10">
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
                      <div role="status" className="flex flex-col gap-4">
                        <span className="sr-only">{t("loading")}</span>
                        <div className="ml-auto h-16 w-1/2 animate-pulse rounded-2xl rounded-br-sm bg-white/10" />
                        <div className="h-64 animate-pulse rounded-2xl bg-white/10" />
                      </div>
                    )
                  ) : turns.length === 0 ? (
                    <div className="animate-in fade-in slide-in-from-bottom-3 mx-auto mt-auto flex flex-col items-center gap-3 text-center duration-500 motion-reduce:animate-none">
                      <CheckCite
                        tone="navy"
                        className="h-auto w-40 [@media(max-height:44rem)]:hidden"
                        label={null}
                      />
                      <h1 className="tb-headline text-3xl font-semibold tracking-tight text-balance rtl:tracking-normal">
                        <DisplayText text={t("title")} />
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
              <div className="relative z-10 px-4 pb-4 @3xl:px-6">
                {!atEnd && !isEmpty && (
                  <Button
                    size="icon"
                    aria-label={t("toEnd")}
                    title={t("toEnd")}
                    className="bg-brand text-brand-foreground hover:bg-brand animate-in fade-in zoom-in-90 absolute start-1/2 -top-11 size-9 -translate-x-1/2 rounded-full bg-none shadow-lg rtl:translate-x-1/2"
                    onClick={() => {
                      const thread = threadRef.current;
                      thread?.scrollTo({
                        top: thread.scrollHeight,
                        behavior: "smooth",
                      });
                    }}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                )}
                <div className="@container mx-auto max-w-3xl">
                  <Composer
                    key={active.id}
                    busy={busy}
                    disabled={!active.turns}
                    file={file}
                    request={request}
                    documents={active.documents}
                    attachable={active.kind === "general"}
                    draft={drafts[active.id] ?? ""}
                    onDraft={setDraft}
                    menu={menu}
                    onMenu={openMenu}
                    requests={requests}
                    regulations={regulations}
                    regulationIds={active.regulationIds}
                    onRequest={chooseRequest}
                    onRegulations={(regulationIds) =>
                      chat.setScope({ regulationIds })
                    }
                    onRemoveRequest={() => chooseRequest(null)}
                    onRemoveDocument={(ref) => chat.setDocument(ref, false)}
                    onSend={(question) => ask(() => chat.send(question))}
                    onStop={chat.stop}
                    onAttach={(next) => {
                      chat.attach(next);
                      if (next) openDocument(ATTACHED);
                      setTab(next ? "document" : "sources");
                      setEvidenceClosed(false);
                    }}
                  />
                </div>
              </div>
              {/* Holds the box in the middle, then lets it slide down. */}
              <div
                inert={!isEmpty}
                className={cn(
                  "relative min-h-0 basis-0 overflow-y-auto px-4 transition-[flex-grow,opacity] duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none @3xl:px-6",
                  isEmpty ? "grow" : "grow-0 opacity-0",
                )}
              >
                {isEmpty && connected && (
                  <ul
                    aria-label={t("starters.label")}
                    className="mx-auto grid max-w-3xl gap-2 pt-1 pb-4 @3xl:grid-cols-2"
                  >
                    {STARTERS.map((key) => {
                      const Icon = key === "gaps" ? ClipboardList : BookOpen;
                      return (
                        <li key={key}>
                          <button
                            type="button"
                            disabled={
                              busy || (key === "gaps" && requests.length === 0)
                            }
                            onClick={() => start(key)}
                            className="hover:border-brand-teal/60 focus-visible:ring-ring/40 flex h-full min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border bg-white/5 px-4 py-3 text-start text-sm leading-5 transition-colors outline-none hover:bg-white/10 focus-visible:ring-[3px] disabled:cursor-default disabled:opacity-50"
                          >
                            <Icon
                              className="text-brand-teal size-4 shrink-0"
                              aria-hidden
                            />
                            {t(`starters.${key}`)}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>

            <aside
              aria-label={t("evidence")}
              className={cn(
                "relative w-full shrink-0 overflow-clip transition-[width,visibility] duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none @3xl:-mt-12 @3xl:block @6xl:mt-0",
                onEvidence ? "block" : "hidden",
                evidenceOpen
                  ? "@3xl:w-80 @5xl:w-96"
                  : "@3xl:invisible @3xl:w-0",
              )}
            >
              {/* Keeps its width while the panel slides open. Its tabs share the
                  row of the bar above, which ends where they start. */}
              <div className="flex h-full w-full flex-col @3xl:w-80 @5xl:w-96">
                <div className="flex h-12 shrink-0 items-center gap-2 px-3">
                  {hasDocument ? (
                    <Segments
                      className="flex-1"
                      navy
                      label={t("evidence")}
                      value={shownTab}
                      onChange={setTab}
                      options={[
                        { value: "sources", label: t("tabs.sources") },
                        { value: "document", label: t("tabs.document") },
                      ]}
                    />
                  ) : (
                    <h2 className="flex-1 px-2 font-semibold">
                      {t("tabs.sources")}
                    </h2>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground hidden @3xl:inline-flex"
                    aria-label={t("closeEvidence")}
                    title={t("closeEvidence")}
                    onClick={() => setEvidenceClosed(true)}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                <div className="section-light bg-card min-h-0 flex-1 overflow-y-auto p-4">
                  {shownTab === "sources" ? (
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
  navy = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
  /** On the navy background */
  navy?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex gap-1 rounded-lg p-1",
        navy ? "bg-white/10" : "bg-secondary",
        className,
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "focus-visible:ring-ring/40 min-h-8 flex-auto cursor-pointer rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px]",
            option.value === value
              ? cn(
                  "text-foreground",
                  navy ? "bg-white/15" : "bg-background shadow-xs",
                )
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
