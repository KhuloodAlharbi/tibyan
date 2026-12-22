"use client";

import type { RegulationOption } from "@backend/assistant/types";
import { Check, Pencil, SquarePen, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { AUTH_PRIMARY } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import type { Conversation } from "@/lib/assistant/types";
import type { useConversations } from "@/lib/assistant/use-conversations";
import { cn } from "@/lib/utils";

export interface RequestOption {
  id: string;
  title: string;
}

const NO_REQUEST = "none";

export function ConversationSidebar({
  chat,
  requests,
  regulations,
  onPick,
  onRequest,
}: {
  chat: ReturnType<typeof useConversations>;
  requests: RequestOption[];
  regulations: RegulationOption[];
  /** After opening a conversation (closes the panel on small screens) */
  onPick: () => void;
  onRequest: (requestId: string | null) => void;
}) {
  const t = useTranslations("assistant.sidebar");
  const id = useId();
  const { active } = chat;
  const chosen = active.regulationIds;

  return (
    <div className="flex flex-col gap-7 p-4">
      <section aria-labelledby={`${id}-chats`} className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 id={`${id}-chats`} className="font-semibold">
            {t("conversations")}
          </h2>
          <Button
            size="icon"
            aria-label={t("new")}
            className={AUTH_PRIMARY}
            onClick={() => {
              chat.create();
              onPick();
            }}
          >
            <SquarePen aria-hidden />
          </Button>
        </div>
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {chat.conversations.map((conversation) => (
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

      {/* A compliance conversation is about its own request. */}
      {active.kind === "general" && (
        <>
      <section className="flex flex-col gap-2 border-t pt-5">
        <h2 id={`${id}-request`} className="text-sm font-semibold">
          {t("request")}
        </h2>
        <Select
          value={active.requestId ?? NO_REQUEST}
          disabled={chat.busy}
          onValueChange={(value) =>
            onRequest(value === NO_REQUEST ? null : value)
          }
        >
          <SelectTrigger aria-labelledby={`${id}-request`}>
            <span className="truncate">
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_REQUEST}>{t("noRequest")}</SelectItem>
            {requests.map((request) => (
              <SelectItem key={request.id} value={request.id}>
                <bdi dir="ltr">{request.id}</bdi>
                {request.title && (
                  <>
                    {" · "}
                    <bdi>{request.title}</bdi>
                  </>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </section>

      <section
        aria-labelledby={`${id}-regulations`}
        className="flex flex-col gap-3 border-t pt-5"
      >
        <h2 id={`${id}-regulations`} className="text-sm font-semibold">
          {t("regulations")}
        </h2>
        <div
          role="group"
          aria-labelledby={`${id}-regulations`}
          className="bg-secondary grid grid-cols-2 gap-1 rounded-lg p-1"
        >
          {[
            { on: chosen === null, label: t("searchAll"), next: null },
            { on: chosen !== null, label: t("searchSome"), next: chosen ?? [] },
          ].map(({ on, label, next }) => (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              disabled={regulations.length === 0}
              onClick={() => chat.setScope({ regulationIds: next })}
              className={cn(
                "focus-visible:ring-ring/40 min-h-9 cursor-pointer rounded-md px-2 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-default",
                on
                  ? "bg-brand-teal text-brand-navy shadow-xs"
                  : "text-muted-foreground enabled:hover:text-foreground disabled:opacity-60",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {chosen !== null && (
          <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {regulations.map((regulation) => (
              <li key={regulation.id}>
                <label className="hover:bg-muted flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-2 text-sm leading-5">
                  <Checkbox
                    className="mt-0.5"
                    checked={chosen.includes(regulation.id)}
                    onCheckedChange={(checked) =>
                      chat.setScope({
                        regulationIds:
                          checked === true
                            ? [...chosen, regulation.id]
                            : chosen.filter((x) => x !== regulation.id),
                      })
                    }
                  />
                  <bdi>{regulation.title}</bdi>
                </label>
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/officer/regulations"
          className="text-compliant-foreground focus-visible:ring-ring/40 self-start rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
        >
          {t("upload")}
        </Link>
      </section>
        </>
      )}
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
        active ? "bg-secondary" : "hover:bg-muted",
      )}
    >
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "focus-visible:ring-ring/40 flex min-h-10 min-w-0 flex-1 cursor-pointer flex-col justify-center rounded-lg px-3 py-1.5 text-start text-sm outline-none focus-visible:ring-[3px]",
          active ? "font-semibold" : "text-muted-foreground",
        )}
      >
        <span className="flex w-full items-center gap-2">
          {unread && (
            <span className="size-2 shrink-0 rounded-full bg-blue-600">
              <span className="sr-only">{t("unread")}</span>
            </span>
          )}
          <bdi className="block min-w-0 flex-1 truncate">{title}</bdi>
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
