"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import {
  Check,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Conversation } from "@/lib/assistant/types";
import type { useConversations } from "@/lib/assistant/use-conversations";
import { cn } from "@/lib/utils";

export interface RequestOption {
  id: string;
  title: string;
}

const GROUPS = ["today", "yesterday", "week", "older"] as const;
type Group = (typeof GROUPS)[number];

const DAY = 86_400_000;
const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Which heading a chat sits under, by the calendar day it last changed. */
function groupOf(updatedAt: string | undefined, now: Date): Group {
  // A chat started on this page has no date yet: it is from now.
  const changed = updatedAt ? new Date(updatedAt) : now;
  const days = Math.round((startOfDay(now) - startOfDay(changed)) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days <= 7 ? "week" : "older";
}

/** The conversations list: it takes the place of the main menu. */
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
  const { active } = chat;
  const [filter, setFilter] = useState("");
  const [now] = useState(() => new Date());
  const needle = filter.trim().toLowerCase();
  const titleOf = (c: Conversation) =>
    c.name ?? c.firstQuestion ?? t("untitled");

  // Only chats with a question: the empty one being typed in isn't listed.
  const saved = chat.conversations.filter((c) => c.firstQuestion !== null);
  const shown = saved
    .filter((c) => !needle || titleOf(c).toLowerCase().includes(needle))
    // Newest first; one without a date was just asked.
    .sort((a, b) =>
      (b.updatedAt ?? "9999").localeCompare(a.updatedAt ?? "9999"),
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <h2 id={`${id}-title`} className="px-2 text-xl font-bold">
        {t("conversations")}
      </h2>

      <Button
        variant="outline"
        className="border-brand-teal text-compliant-foreground hover:bg-compliant-tint hover:text-compliant-foreground w-full"
        onClick={() => {
          chat.create();
          onPick();
        }}
      >
        <Plus aria-hidden />
        {t("new")}
      </Button>

      <div className="relative">
        <Search
          className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          aria-label={t("search")}
          placeholder={t("search")}
          className="h-10 ps-9"
        />
      </div>

      <nav
        aria-labelledby={`${id}-title`}
        className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1"
      >
        {shown.length === 0 && (
          <p className="text-muted-foreground px-2 text-sm">
            {saved.length === 0 ? t("empty") : t("noMatches")}
          </p>
        )}
        {GROUPS.map((group) => {
          const rows = shown.filter((c) => groupOf(c.updatedAt, now) === group);
          if (rows.length === 0) return null;
          return (
            <section key={group} className="flex flex-col gap-1">
              <h3 className="text-muted-foreground px-2 text-xs font-medium">
                {t(`groups.${group}`)}
              </h3>
              <ul className="flex flex-col gap-0.5">
                {rows.map((conversation) => (
                  <ConversationRow
                    key={conversation.id}
                    conversation={conversation}
                    title={titleOf(conversation)}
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
      </nav>
    </div>
  );
}

function ConversationRow({
  conversation,
  title,
  active,
  locked,
  onOpen,
  onRename,
  onRemove,
}: {
  conversation: Conversation;
  title: string;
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
  // A menu item was chosen: focus goes to what it opened, not back to "⋯".
  const acted = useRef(false);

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

  if (confirming) {
    return (
      <li
        className="flex items-center gap-1 rounded-lg px-1"
        onKeyDown={(event) => event.key === "Escape" && setConfirming(false)}
      >
        <Button
          autoFocus
          variant="ghost"
          size="sm"
          className="bg-noncompliant-tint text-noncompliant-foreground hover:bg-noncompliant-tint hover:text-noncompliant-foreground h-9 flex-1"
          onClick={onRemove}
        >
          {t("confirmDelete")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-9"
          onClick={() => setConfirming(false)}
        >
          {t("cancel")}
        </Button>
      </li>
    );
  }

  return (
    <li
      className={cn(
        "group flex items-center rounded-lg transition-colors",
        active ? "bg-secondary" : "hover:bg-muted",
      )}
    >
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "focus-visible:ring-ring/40 min-h-10 min-w-0 flex-1 cursor-pointer truncate rounded-lg px-3 text-start text-sm outline-none focus-visible:ring-[3px]",
          active ? "font-semibold" : "text-muted-foreground",
        )}
      >
        <bdi>{title}</bdi>
      </button>
      <Dropdown.Root>
        <Dropdown.Trigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("more")}
            className={cn(
              "text-muted-foreground size-8 shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100",
              active && "opacity-100",
            )}
          >
            <MoreHorizontal aria-hidden />
          </Button>
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            align="end"
            sideOffset={4}
            onCloseAutoFocus={(event) => {
              if (acted.current) {
                event.preventDefault();
                acted.current = false;
              }
            }}
            className="bg-popover text-popover-foreground z-50 min-w-40 rounded-md border p-1 shadow-md"
          >
            <Dropdown.Item
              onSelect={() => {
                acted.current = true;
                setName(conversation.name ?? title);
              }}
              className="data-[highlighted]:bg-muted flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm outline-none"
            >
              <Pencil className="size-4" aria-hidden />
              {t("rename")}
            </Dropdown.Item>
            <Dropdown.Item
              disabled={locked}
              onSelect={() => {
                acted.current = true;
                setConfirming(true);
              }}
              className="text-noncompliant-foreground data-[highlighted]:bg-noncompliant-tint flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm outline-none data-[disabled]:cursor-default data-[disabled]:opacity-50"
            >
              <Trash2 className="size-4" aria-hidden />
              {t("delete")}
            </Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
    </li>
  );
}
