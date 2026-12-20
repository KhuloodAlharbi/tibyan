"use client";

import type { ChatSummary } from "@backend/assistant/chat-schema";
import type { RegulationOption } from "@backend/assistant/types";
import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Notice } from "@/components/auth/auth-ui";
import { CheckCite, DataPattern } from "@/components/brand/elements";
import { useSidebarSlots } from "@/components/portal/sidebar-slot";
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
import { RegulationViewer } from "./regulation-viewer";
import { ScopeChips } from "./scope-chips";
import { Passage } from "./source-list";
import { TurnView } from "./turn-view";

interface Props {
  /** False until ASSISTANT_API_URL is set */
  connected: boolean;
  chats: ChatSummary[];
  requests: RequestOption[];
  regulations: RegulationOption[];
}

/**
 * The chat, with the document panel beside it when a source is open. The
 * conversations list is not drawn here: it goes into the portal sidebar's
 * slot, in place of the main menu.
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
  const sidebar = useSidebarSlots();
  // Closed until the user opens a source or a highlighted part.
  const [panelOpen, setPanelOpen] = useState(false);
  const [tab, setTab] = useState<"sources" | "document">("sources");
  const [opened, setOpened] = useState<{
    turnId: string;
    marker: Marker | null;
  } | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);

  // The answer whose evidence is on show: the one clicked, or the last.
  const last = turns.at(-1);
  const shown = turns.find((x) => x.id === opened?.turnId) ?? last;
  const marker = shown?.id === opened?.turnId ? (opened?.marker ?? null) : null;
  const sources = shown?.sources ?? [];
  // The regulation on show: the one picked, or the answer's first.
  const viewSource =
    sources[marker?.kind === "source" ? marker.index : 0] ?? null;
  // Highlights only fit the document they were made for.
  const highlights =
    shown && file && shown.fileName === file.name ? shown.highlights : [];

  // Follow the answer as it grows, unless the user has scrolled up.
  useEffect(() => {
    const thread = threadRef.current;
    if (thread && followRef.current) thread.scrollTop = thread.scrollHeight;
  }, [turns]);

  function show(turnId: string, next: Marker | null) {
    setOpened({ turnId, marker: next });
    if (!next) return;
    setTab(next.kind === "source" ? "sources" : "document");
    setPanelOpen(true);
  }

  function ask(run: () => void) {
    followRef.current = true;
    setOpened(null);
    setPanelOpen(false);
    setTab(file ? "document" : "sources");
    run();
  }

  const conversations = (
    <ConversationSidebar
      chat={chat}
      onPick={() => {
        sidebar?.closeMenu();
        setOpened(null);
        setPanelOpen(false);
        followRef.current = true;
      }}
    />
  );

  return (
    <div className="@container">
      {sidebar?.slots.map((slot, i) =>
        createPortal(conversations, slot, `c${i}`),
      )}
      <div className="bg-background relative flex h-[calc(100svh-4rem)] overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            <section
              aria-label={t("chat")}
              className={cn(
                "relative min-w-0 flex-1 flex-col",
                panelOpen ? "hidden @3xl:flex" : "flex",
              )}
            >
              <div
                aria-hidden
                className="bg-background pointer-events-none absolute inset-0 overflow-hidden"
              >
                <DataPattern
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
                className="relative flex-1 overflow-y-auto px-4 py-6 @3xl:px-6"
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
                      <CheckCite className="h-auto w-56" label={null} />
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
                <div className="mx-auto flex max-w-2xl flex-col gap-2">
                  <ScopeChips
                    chat={chat}
                    requests={requests}
                    regulations={regulations}
                  />
                  <Composer
                    key={active.id}
                    busy={busy}
                    disabled={!active.turns}
                    file={file}
                    onSend={(question) => ask(() => chat.send(question))}
                    onStop={chat.stop}
                    onAttach={(next) => {
                      chat.attach(next);
                      setTab(next ? "document" : "sources");
                    }}
                  />
                </div>
              </div>
            </section>

            {panelOpen && (
              <aside
                aria-label={t("evidence")}
                className="bg-card flex w-full shrink-0 flex-col @3xl:w-[24rem] @3xl:border-s @5xl:w-[28rem] @7xl:w-[34rem]"
              >
                <div className="flex items-center gap-2 border-b p-3">
                  <Segments
                    className="flex-1"
                    label={t("evidence")}
                    value={tab}
                    onChange={setTab}
                    options={[
                      { value: "sources", label: t("tabs.sources") },
                      { value: "document", label: t("tabs.document") },
                    ]}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0"
                    aria-label={t("sources.closePanel")}
                    onClick={() => setPanelOpen(false)}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                {tab === "sources" ? (
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {!viewSource ? (
                      <p className="text-muted-foreground p-4 text-sm">
                        {t("noSources")}
                      </p>
                    ) : viewSource.file ? (
                      <RegulationViewer
                        key={viewSource.file}
                        source={viewSource}
                      />
                    ) : (
                      <div className="flex flex-col gap-3 p-4 text-sm">
                        <p className="text-muted-foreground">
                          {t("sources.noFile")}
                        </p>
                        <p
                          dir="auto"
                          className="bg-background rounded-lg border px-4 py-3 leading-7 whitespace-pre-line"
                        >
                          <Passage
                            text={viewSource.chunk_text}
                            quote={viewSource.quote}
                          />
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    {file ? (
                      <DocumentView
                        key={`${file.name}-${file.lastModified}-${file.size}`}
                        file={file}
                        highlights={highlights}
                        selected={
                          marker?.kind === "highlight"
                            ? marker.index
                            : highlights.length > 0
                              ? 0
                              : null
                        }
                        onSelect={(index) =>
                          shown && show(shown.id, { kind: "highlight", index })
                        }
                      />
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        {shown?.fileName
                          ? t("document.attachAgain", { name: shown.fileName })
                          : t("document.none")}
                      </p>
                    )}
                  </div>
                )}
              </aside>
            )}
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
