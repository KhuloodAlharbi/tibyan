"use client";

import { Check, Pencil, Search, SquarePen, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Conversation } from "@/lib/assistant/types";
import type { useConversations } from "@/lib/assistant/use-conversations";
import { formatDate } from "@/lib/format";
import { matches } from "@/lib/plain-text";
import { cn } from "@/lib/utils";

type Group = "today" | "yesterday" | "week" | "older";
const GROUPS: Group[] = ["today", "yesterday", "week", "older"];
const DAY = 86_400_000;

/** Which heading a chat goes under, by the day in Riyadh. */
function groupOf({ updatedAt }: Conversation, now: number): Group {
  if (!updatedAt) return "today";
  const day = (time: number) => formatDate("en-CA", time);
  const then = Date.parse(updatedAt);
  if (day(then) === day(now)) return "today";
  if (day(then) === day(now - DAY)) return "yesterday";
  return now - then < 7 * DAY ? "week" : "older";
}

export function ConversationSidebar({
  chat,
  onPick,
}: {
  chat: ReturnType<typeof useConversations>;
  /** After opening a conversation (closes the panel on small screens) */
  onPick: () => void;
}) {
  const t = useTranslations("assistant.sidebar");
  const id = useId();
  const [search, setSearch] = useState("");
  const [now] = useState(() => Date.now());
  const { active } = chat;
  // The empty chat is what the "new" button opens, so it isn't listed.
  const found = chat.conversations.filter(
    (c) =>
      (c.firstQuestion || c.kind === "compliance") &&
      matches(
        [c.name, c.firstQuestion, c.requestId, c.requestTitle].join(" "),
        search,
      ),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 p-4 pb-3">
        <Button
          size="lg"
          className="bg-brand text-brand-foreground hover:bg-brand/85 h-11 w-full rounded-xl bg-none font-semibold shadow-none"
          onClick={() => {
            chat.create();
            onPick();
          }}
        >
          <SquarePen aria-hidden />
          {t("new")}
        </Button>
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="ps-9"
          />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-2 pt-1 pb-4">
        {found.length === 0 && (
          <p className="text-muted-foreground px-3 text-sm">
            {search ? t("noMatch") : t("empty")}
          </p>
        )}
        {GROUPS.map((group) => {
          const rows = found.filter((c) => groupOf(c, now) === group);
          if (rows.length === 0) return null;
          return (
            <section key={group} aria-labelledby={`${id}-${group}`}>
              <h2
                id={`${id}-${group}`}
                className="text-muted-foreground px-3 pb-1.5 text-xs font-medium"
              >
                {t(`groups.${group}`)}
              </h2>
              <ul className="flex flex-col gap-0.5">
                {rows.map((conversation) => (
                  <ConversationRow
                    key={conversation.id}
                    conversation={conversation}
                    active={conversation.id === active.id}
                    locked={Boolean(
                      conversation.turns?.some((x) => x.status === "streaming"),
                    )}
                    onOpen={() => {
                      chat.open(conversation);
                      onPick();
                    }}
                    onRename={(name) => chat.rename(conversation, name)}
                    onRemove={() => chat.remove(conversation)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ConversationRow({
  conversation,
  active,
  locked,
  onOpen,
  onRename,
  onRemove,
}: {
  conversation: Conversation;
  active: boolean;
  /** An answer is arriving: it can't be deleted */
  locked: boolean;
  onOpen: () => void;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("assistant.sidebar");
  const [name, setName] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const compliance = conversation.kind === "compliance";
  const title =
    conversation.name ??
    (compliance
      ? (conversation.requestTitle ?? t("complianceTitle"))
      : (conversation.firstQuestion ?? t("untitled")));
  const unread =
    (conversation.latestVersion ?? 0) > (conversation.viewedVersion ?? 0);

  if (name !== null) {
    const save = () => {
      onRename(name);
      setName(null);
    };
    return (
      <li>
        <form
          className="flex gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <Input
            autoFocus
            aria-label={t("name")}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setName(null)}
            className="h-9"
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            aria-label={t("save")}
          >
            <Check aria-hidden />
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li
      className={cn(
        "flex items-center rounded-lg pe-1 transition-colors",
        active ? "bg-compliant-tint" : "hover:bg-muted",
      )}
    >
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "focus-visible:ring-ring/40 flex min-h-10 min-w-0 flex-1 cursor-pointer flex-col justify-center rounded-lg px-3 py-1.5 text-start text-sm outline-none focus-visible:ring-[3px]",
          active && "font-semibold",
        )}
      >
        <span className="flex w-full items-center gap-2">
          {unread && (
            <span className="size-2 shrink-0 rounded-full bg-blue-600">
              <span className="sr-only">{t("unread")}</span>
            </span>
          )}
          <bdi className="block min-w-0 flex-1 truncate text-left rtl:text-right">
            {title}
          </bdi>
        </span>
        {conversation.requestId && (
          <bdi
            dir="ltr"
            className="text-compliant-foreground self-start text-xs font-medium"
          >
            {conversation.requestId}
          </bdi>
        )}
      </button>
      {active && !confirming && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground size-8"
          aria-label={t("rename")}
          onClick={() => setName(conversation.name ?? "")}
        >
          <Pencil aria-hidden />
        </Button>
      )}
      {active && !compliance && (
        <Button
          variant="ghost"
          size={confirming ? "xs" : "icon"}
          disabled={locked}
          aria-label={confirming ? undefined : t("delete")}
          onClick={() => (confirming ? onRemove() : setConfirming(true))}
          onBlur={() => setConfirming(false)}
          className={
            confirming
              ? "bg-noncompliant-tint text-noncompliant-foreground hover:bg-noncompliant-tint hover:text-noncompliant-foreground h-8"
              : "text-muted-foreground size-8"
          }
        >
          {confirming ? t("confirmDelete") : <Trash2 aria-hidden />}
        </Button>
      )}
    </li>
  );
}
