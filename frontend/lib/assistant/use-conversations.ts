"use client";

import {
  deleteChatAction,
  loadTurnsAction,
  saveTurnAction,
  updateChatAction,
} from "@backend/assistant/actions";
import type { ChatSummary } from "@backend/assistant/chat-schema";
import { readEvents } from "@backend/assistant/stream";
import type { AskRequest, AssistantEvent } from "@backend/assistant/types";
import { useEffect, useRef, useState } from "react";

import type { Conversation, Turn } from "./types";

const HISTORY_LENGTH = 10;

const newConversation = (): Conversation => ({
  id: crypto.randomUUID(),
  name: null,
  requestId: null,
  regulationIds: null,
  documents: [],
  firstQuestion: null,
  turns: [],
  kind: "general",
  requestTitle: null,
  latestVersion: null,
  viewedVersion: null,
});

const info = ({
  id,
  name,
  requestId,
  regulationIds,
  documents,
}: Conversation) => ({
  id,
  name,
  requestId,
  regulationIds,
  documents,
});

function applyEvent(turn: Turn, event: AssistantEvent): Turn {
  switch (event.type) {
    case "sources":
      return { ...turn, sources: event.sources };
    case "highlights":
      return { ...turn, highlights: event.highlights };
    case "text":
      return { ...turn, text: turn.text + event.text };
    case "error":
      return { ...turn, status: "error", error: event.code };
    case "done":
      return { ...turn, status: "done" };
  }
}

export function useConversations(
  saved: ChatSummary[],
  language: AskRequest["language"],
) {
  const [conversations, setConversations] = useState<Conversation[]>(() => [
    newConversation(),
    ...saved.map((chat) => ({
      ...chat,
      // An empty list would search nothing: it means all of them.
      regulationIds: chat.regulationIds?.length ? chat.regulationIds : null,
      turns: null,
    })),
  ]);
  const [activeId, setActiveId] = useState(conversations[0].id);
  const [problem, setProblem] = useState<"load" | "save" | null>(null);
  // Documents stay in memory only: they aren't saved with the chat.
  const [files, setFiles] = useState<Record<string, File>>({});
  const running = useRef<AbortController | null>(null);
  // Changes are saved one after another, so a later one can't be overtaken.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const active =
    conversations.find((c) => c.id === activeId) ?? conversations[0];
  const turns = active.turns ?? [];
  const busy = conversations.some((c) =>
    c.turns?.some((turn) => turn.status === "streaming"),
  );
  useEffect(() => () => running.current?.abort(), []);

  const update = (id: string, change: (c: Conversation) => Conversation) =>
    setConversations((all) => all.map((c) => (c.id === id ? change(c) : c)));

  function save(change: () => Promise<boolean>) {
    queue.current = queue.current
      .then(change)
      .catch(() => false)
      .then((ok) => setProblem(ok ? null : "save"));
  }

  /** A chat is first saved with its first question. */
  function change(conversation: Conversation) {
    update(conversation.id, () => conversation);
    if (conversation.firstQuestion) {
      save(() => updateChatAction(info(conversation)));
    }
  }

  async function open(conversation: Conversation) {
    setActiveId(conversation.id);
    setProblem(null);
    if (conversation.turns) return;
    const loaded = await loadTurnsAction(conversation.id).catch(() => null);
    if (loaded) {
      update(conversation.id, (c) => ({ ...c, turns: c.turns ?? loaded }));
    } else {
      setProblem("load");
    }
  }

  async function ask(
    question: string,
    before: Turn[],
    replaces?: string,
  ) {
    if (running.current || !active.turns) return;
    const stop = new AbortController();
    running.current = stop;
    const chat = info(active);
    const file = files[chat.id] ?? null;
    const { documents } = chat;
    let turn: Turn = {
      id: crypto.randomUUID(),
      question,
      askedAt: new Date(),
      fileName: file?.name ?? null,
      documents,
      analysisId: null,
      status: "streaming",
      error: null,
      text: "",
      sources: [],
      highlights: [],
    };
    const show = (next: Turn) => {
      turn = next;
      update(chat.id, (c) => ({
        ...c,
        firstQuestion: c.firstQuestion ?? question,
        updatedAt: next.askedAt.toISOString(),
        turns: [...before, next],
      }));
    };
    show(turn);
    // Saved now as stopped, so closing the page doesn't lose the question.
    const started = { ...turn, status: "stopped" as const };
    save(() => saveTurnAction(chat, started, replaces ?? null));

    const body: AskRequest = {
      question,
      // Older answers about an assessment stay out of general questions.
      history: before
        .filter((t) => t.text && !t.analysisId)
        .flatMap((t) => [
          { role: "user" as const, content: t.question },
          { role: "assistant" as const, content: t.text },
        ])
        .slice(-HISTORY_LENGTH),
      language,
      request_id: chat.requestId,
      regulation_ids: chat.regulationIds,
      documents,
      analysis_id: null,
    };
    const form = new FormData();
    form.set("ask", JSON.stringify(body));
    if (file) form.set("file", file);

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        body: form,
        signal: stop.signal,
      });
      if (!response.ok || !response.body) throw new Error("refused");
      for await (const event of readEvents(response.body)) {
        show(applyEvent(turn, event));
      }
    } catch {
      if (stop.signal.aborted) show({ ...turn, status: "stopped" });
    }
    // Failed, or closed without "done": the answer is incomplete.
    if (turn.status === "streaming") {
      show({ ...turn, status: "error", error: "unavailable" });
    }
    running.current = null;
    const { status } = turn;
    if (status !== "streaming") {
      const finished = { ...turn, status };
      save(() => saveTurnAction(chat, finished, null));
    }
  }

  return {
    conversations,
    active,
    turns,
    busy,
    problem,
    file: files[active.id] ?? null,
    send: (question: string) => ask(question, turns),
    retry: () => {
      const last = turns.at(-1);
      if (last) {
        ask(last.question, turns.slice(0, -1), last.id);
      }
    },
    stop: () => running.current?.abort(),
    attach: (file: File | null) =>
      setFiles((all) => {
        const next = { ...all };
        if (file) next[active.id] = file;
        else delete next[active.id];
        return next;
      }),
    open,
    create: () => {
      // Reuse an empty conversation instead of stacking them up.
      const empty = conversations.find(
        (c) => c.kind === "general" && c.turns?.length === 0 && !files[c.id],
      );
      const next = empty ?? newConversation();
      if (!empty) setConversations([next, ...conversations]);
      setActiveId(next.id);
      setProblem(null);
    },
    rename: (conversation: Conversation, name: string) =>
      change({ ...conversation, name: name.trim().slice(0, 200) || null }),
    remove: (conversation: Conversation) => {
      const rest = conversations.filter((c) => c.id !== conversation.id);
      const isEmpty = (c: Conversation) =>
        c.kind === "general" && c.turns?.length === 0;
      const next = rest.some(isEmpty) ? rest : [newConversation(), ...rest];
      setConversations(next);
      if (conversation.id === active.id) {
        setActiveId(next.find(isEmpty)!.id);
      }
      if (conversation.firstQuestion) {
        save(() => deleteChatAction(conversation.id));
      }
    },
    setScope: (
      scope: Partial<Pick<Conversation, "requestId" | "regulationIds">>,
    ) =>
      change({
        ...active,
        ...scope,
        // The documents belong to the request: another one starts without any.
        documents:
          scope.requestId === undefined || scope.requestId === active.requestId
            ? active.documents
            : [],
      }),
    /** Puts one of the request's documents in the chat, or takes it out. */
    setDocument: (ref: string, use: boolean) =>
      change({
        ...active,
        documents: use
          ? [...new Set([...active.documents, ref])]
          : active.documents.filter((x) => x !== ref),
      }),
  };
}
