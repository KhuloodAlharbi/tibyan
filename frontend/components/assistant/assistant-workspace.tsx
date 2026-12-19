"use client";

import type { ChatSummary } from "@backend/assistant/chat-schema";
import type {
  AssistantSource,
  RegulationOption,
} from "@backend/assistant/types";
import { PanelLeft, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { CheckCite, DataPattern } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import Glow from "@/components/ui/glow";
import type { Locale } from "@/i18n/routing";
import { buildGraph } from "@/lib/assistant/map-layout";
import { useConversations } from "@/lib/assistant/use-conversations";
import { cn } from "@/lib/utils";

import type { Marker } from "./answer-text";
import { Composer } from "./composer";
import {
  ConversationSidebar,
  type RequestOption,
} from "./conversation-sidebar";
import { DocumentView } from "./document-view";
import { EvidenceMap } from "./evidence-map";
import { SourceList } from "./source-list";
import { TurnView } from "./turn-view";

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
  const threadRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);

  // The answer whose evidence is on show: the one clicked, or the last.
  const last = turns.at(-1);
  const shown = turns.find((x) => x.id === opened?.turnId) ?? last;
  const marker = shown?.id === opened?.turnId ? (opened?.marker ?? null) : null;
  const sources = shown?.sources ?? [];
  const openSource =
    marker?.kind === "source"
      ? (sources[marker.index]?.chunk_id ?? null)
      : null;
  // Highlights only fit the document they were made for.
  const highlights =
    shown && file && shown.fileName === file.name ? shown.highlights : [];

  // Rebuilt only when sources change, not with every word that arrives.
  const sourcesKey = turns.map((x) => `${x.id}:${x.sources.length}`).join();
  const graph = useMemo(
    () =>
      buildGraph(
        turns,
        (source: AssistantSource) =>
          source.article_label ||
          (source.article_number
            ? t("sources.article", { number: source.article_number })
            : source.chunk_id),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourcesKey, t],
  );
  const current = useMemo(
    () =>
      new Set([
        ...(shown ? [`question:${shown.id}`] : []),
        ...(shown?.sources ?? []).flatMap((s) => [
          s.chunk_id,
          `regulation:${s.regulation_id}`,
        ]),
      ]),
    [shown],
  );

  // Follow the answer as it grows, unless the user has scrolled up.
  useEffect(() => {
    const thread = threadRef.current;
    if (thread && followRef.current) thread.scrollTop = thread.scrollHeight;
  }, [turns]);

  function show(turnId: string, next: Marker | null) {
    setOpened({ turnId, marker: next });
    if (!next) return;
    setTab(next.kind === "source" ? "sources" : "document");
    setView("evidence");
  }

  function openSourceById(chunkId: string | null) {
    if (chunkId === null) {
      if (shown) setOpened({ turnId: shown.id, marker: null });
      return;
    }
    // The map also holds articles from earlier answers.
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
    setTab(file ? "document" : "sources");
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
                "relative min-w-0 flex-1 flex-col @3xl:flex",
                view === "chat" ? "flex" : "hidden",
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
                <div className="mx-auto max-w-2xl">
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
                  graph.nodes.length > 0 ? (
                    <div className="flex flex-col gap-4">
                      <EvidenceMap
                        graph={graph}
                        current={current}
                        selected={openSource}
                        onSelect={openSourceById}
                      />
                      <SourceList
                        sources={sources}
                        selected={openSource}
                        onSelect={openSourceById}
                      />
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {t("noSources")}
                    </p>
                  )
                ) : file ? (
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
