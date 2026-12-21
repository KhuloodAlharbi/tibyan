"use client";

import {
  complianceStateAction,
  deleteChatAction,
  loadTurnsAction,
  markViewedAction,
  retryAssessmentAction,
  saveTurnAction,
  updateChatAction,
} from "@backend/assistant/actions";
import type { ChatSummary } from "@backend/assistant/chat-schema";
import { readEvents } from "@backend/assistant/stream";
import type { AskRequest, AssistantEvent } from "@backend/assistant/types";
import type { ComplianceThread } from "@backend/compliance-agent/chat-types";
import {
  type Command,
  commandOf,
  commandReply,
} from "@backend/compliance-agent/intent";
import type { Recommendation } from "@backend/compliance-agent/schemas";
import { useEffect, useRef, useState } from "react";

import type { Conversation, Turn } from "./types";

const HISTORY_LENGTH = 10;
/** How often results and unread marks are read again */
const POLL_MS = 5_000;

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
    ...saved.map((chat) => ({ ...chat, turns: null })),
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
  const [thread, setThread] = useState<ComplianceThread | null>(null);
  // The version each compliance conversation's next question is about. A newer
  // result never changes it: the officer does.
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [retryProblem, setRetryProblem] = useState(false);
  const compliance = active.kind === "compliance" ? active.id : null;
  // Officer requests in flight and unsaved drafts, by analysis version
  const [reports, setReports] = useState<
    Record<string, "busy" | "in-progress" | "failed">
  >({});
  const [drafts, setDrafts] = useState<
    Record<string, "busy" | "failed" | Recommendation[]>
  >({});

  // Button presses shown in the chat. Kept in the page only, like the drafts.
  const [actions, setActions] = useState<
    { chatId: string; kind: "report" | "recommendations"; analysisId: string; at: number; typed: boolean }[]
  >([]);
  /** Pressing again moves the same answer to the end of the chat. */
  const addAction = (kind: "report" | "recommendations", analysisId: string, typed: boolean) =>
    setActions((all) => [
      ...all.filter((a) => a.kind !== kind || a.analysisId !== analysisId),
      { chatId: active.id, kind, analysisId, typed, at: Date.now() },
    ]);

  const post = (path: string, analysisId: string) =>
    fetch(path, {
      method: "POST",
      body: JSON.stringify({ requestId: active.requestId, analysisId }),
    }).then((response) => {
      if (!response.ok) throw new Error("refused");
      return response.json();
    });

  /** The report itself arrives with the next poll. */
  async function makeReport(analysisId: string, typed = false) {
    addAction("report", analysisId, typed);
    if (reports[analysisId] === "busy") return;
    setReports((all) => ({ ...all, [analysisId]: "busy" }));
    const status = await post("/api/compliance/report", analysisId)
      .then((body) => body.status as string)
      .catch(() => "failed");
    setReports((all) => {
      const next = { ...all };
      if (status === "ready") delete next[analysisId];
      else next[analysisId] = status === "in_progress" ? "in-progress" : "failed";
      return next;
    });
  }

  async function makeDraft(analysisId: string, typed = false) {
    addAction("recommendations", analysisId, typed);
    // An edited draft is only replaced after it is discarded.
    const current = drafts[analysisId];
    if (current === "busy" || Array.isArray(current)) return;
    setDrafts((all) => ({ ...all, [analysisId]: "busy" }));
    const draft = await post("/api/compliance/recommendations", analysisId)
      .then((body) => body.recommendations as Recommendation[])
      .catch(() => "failed" as const);
    setDrafts((all) => ({ ...all, [analysisId]: draft }));
  }

  /** A typed request: answered by code, and runs what the button runs. */
  function command(
    kind: Command,
    question: string,
    analysisId: string,
    before: Turn[],
  ) {
    const partial = Boolean(thread?.results.find((r) => r.analysisId === analysisId)?.partial);
    const turn = {
      id: crypto.randomUUID(),
      question,
      askedAt: new Date(),
      fileName: null,
      documents: [],
      analysisId,
      status: "done" as const,
      error: null,
      text: commandReply(kind, language, partial),
      sources: [],
      highlights: [],
    };
    const chat = info(active);
    update(chat.id, (c) => ({
      ...c,
      firstQuestion: c.firstQuestion ?? question,
      turns: [...before, turn],
    }));
    save(() => saveTurnAction(chat, turn, null));
    if (partial) return;
    if (kind === "report") makeReport(analysisId, true);
    if (kind === "recommendations") makeDraft(analysisId, true);
  }

  // Results arrive by themselves. Reading them never starts an assessment.
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function receive(
      state: NonNullable<Awaited<ReturnType<typeof complianceStateAction>>>,
    ) {
      const open = state.thread;
      const newest = open?.results.findLast((r) => r.status === "completed");
      const seen = state.chats.find((c) => c.id === open?.chatId);
      // The result is on screen: it has been read.
      if (
        open &&
        seen &&
        newest &&
        newest.version > (seen.viewedVersion ?? 0) &&
        (await markViewedAction(open.chatId, newest.version).catch(() => false))
      ) {
        seen.viewedVersion = newest.version;
      }
      if (stopped) return;
      setThread(open);
      // With no completed version, questions go to the latest partial one.
      const answerable = newest ?? open?.results.findLast((r) => r.partial);
      if (open && answerable) {
        setSelected((all) =>
          all[open.chatId]
            ? all
            : { ...all, [open.chatId]: answerable.analysisId },
        );
      }
      setConversations((all) => {
        const fresh = new Map(state.chats.map((c) => [c.id, c]));
        const known = all.map((c) => {
          const next = fresh.get(c.id);
          fresh.delete(c.id);
          return next
            ? {
                ...c,
                requestTitle: next.requestTitle,
                latestVersion: next.latestVersion,
                viewedVersion: next.viewedVersion,
              }
            : c;
        });
        const added = [...fresh.values()].map((c) => ({ ...c, turns: null }));
        return [...known.slice(0, 1), ...added, ...known.slice(1)];
      });
    }
    async function poll() {
      if (document.visibilityState === "visible") {
        const state = await complianceStateAction(compliance, language).catch(
          () => null,
        );
        if (state && !stopped) await receive(state);
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [compliance, language]);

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
    if (conversation.firstQuestion || conversation.kind === "compliance") {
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
    /** The version of the question asked again */
    version?: string | null,
  ) {
    if (running.current || !active.turns) return;
    const analysisId = compliance
      ? (version ?? selected[compliance] ?? null)
      : null;
    if (compliance && !analysisId) return;
    const kind = compliance && !replaces ? commandOf(question) : null;
    if (kind) return command(kind, question, analysisId!, before);
    const stop = new AbortController();
    running.current = stop;
    const chat = info(active);
    const file = compliance ? null : (files[chat.id] ?? null);
    const documents = compliance ? [] : chat.documents;
    let turn: Turn = {
      id: crypto.randomUUID(),
      question,
      askedAt: new Date(),
      fileName: file?.name ?? null,
      documents,
      analysisId,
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
        turns: [...before, next],
      }));
    };
    show(turn);
    // Saved now as stopped, so closing the page doesn't lose the question.
    const started = { ...turn, status: "stopped" as const };
    save(() => saveTurnAction(chat, started, replaces ?? null));

    const body: AskRequest = {
      question,
      // An answer about another version must not leak into this one.
      history: before
        .filter((t) => t.text && t.analysisId === analysisId)
        .flatMap((t) => [
          { role: "user" as const, content: t.question },
          { role: "assistant" as const, content: t.text },
        ])
        .slice(-HISTORY_LENGTH),
      language,
      request_id: chat.requestId,
      regulation_ids: chat.regulationIds,
      documents,
      analysis_id: analysisId,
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
        ask(last.question, turns.slice(0, -1), last.id, last.analysisId);
      }
    },
    thread: thread?.chatId === compliance ? thread : null,
    selectedAnalysis: compliance ? (selected[compliance] ?? null) : null,
    selectAnalysis: (analysisId: string) => {
      if (compliance) {
        setSelected((all) => ({ ...all, [compliance]: analysisId }));
      }
    },
    retryProblem,
    reports,
    drafts,
    makeReport,
    makeDraft,
    actions: actions.filter((a) => a.chatId === active.id),
    editDraft: (analysisId: string, next: Recommendation[]) =>
      setDrafts((all) => ({ ...all, [analysisId]: next })),
    discardDraft: (analysisId: string) => {
      // Its bubble has nothing left to show.
      setActions((all) => all.filter((a) => a.kind !== "recommendations" || a.analysisId !== analysisId));
      setDrafts((all) => {
        const next = { ...all };
        delete next[analysisId];
        return next;
      });
    },
    retryAssessment: async (version: number, selective: boolean) => {
      if (!compliance) return;
      const result = await retryAssessmentAction(compliance, version, selective).catch(
        () => "failed" as const,
      );
      setRetryProblem(result !== "started");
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
      if (conversation.kind === "compliance") return;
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
