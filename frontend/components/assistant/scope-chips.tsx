"use client";

import type { RegulationOption } from "@backend/assistant/types";
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import type { useConversations } from "@/lib/assistant/use-conversations";
import { cn } from "@/lib/utils";

import type { RequestOption } from "./conversation-sidebar";

const NO_REQUEST = "none";

const CHIP =
  "border-input bg-card hover:bg-muted focus-visible:ring-ring/40 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs whitespace-nowrap shadow-none outline-none focus-visible:ring-[3px]";

/**
 * Two small chips above the question box: which submitted request the
 * question is about, and which regulations are searched. They change the
 * same conversation settings the sidebar used to hold.
 */
export function ScopeChips({
  chat,
  requests,
  regulations,
}: {
  chat: ReturnType<typeof useConversations>;
  requests: RequestOption[];
  regulations: RegulationOption[];
}) {
  const t = useTranslations("assistant.scope");
  const s = useTranslations("assistant.sidebar");
  const { active } = chat;
  const chosen = active.regulationIds;

  return (
    <div role="group" aria-label={t("label")} className="flex flex-wrap gap-2">
      <Select
        value={active.requestId ?? NO_REQUEST}
        onValueChange={(value) =>
          chat.setScope({ requestId: value === NO_REQUEST ? null : value })
        }
      >
        <SelectTrigger
          aria-label={t("requestLabel")}
          className={cn(CHIP, "h-8 w-auto justify-start px-3 py-0")}
        >
          <span className="text-muted-foreground">{t("requestLabel")}:</span>
          <span className="max-w-48 truncate font-medium">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_REQUEST}>{s("noRequest")}</SelectItem>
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

      <Popover.Root>
        <Popover.Trigger aria-label={t("regulationsLabel")} className={CHIP}>
          <span className="text-muted-foreground">
            {t("regulationsLabel")}:
          </span>
          <span className="font-medium">
            {chosen === null
              ? t("allRegulations")
              : chosen.length === 0
                ? t("chooseRegulations")
                : t("someRegulations", { count: chosen.length })}
          </span>
          <ChevronDown className="text-muted-foreground size-4" aria-hidden />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="top"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            className="bg-popover text-popover-foreground z-50 flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-3 rounded-xl border p-3 shadow-lg outline-none"
          >
            <div
              role="group"
              aria-label={t("regulationsLabel")}
              className="bg-secondary grid shrink-0 grid-cols-2 gap-1 rounded-lg p-1"
            >
              {[
                { on: chosen === null, label: s("searchAll"), next: null },
                {
                  on: chosen !== null,
                  label: s("searchSome"),
                  next: chosen ?? [],
                },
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
              <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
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

            {/* Uploading regulations lives on the Regulations page. */}
            <Link
              href="/officer/regulations"
              className="text-compliant-foreground focus-visible:ring-ring/40 shrink-0 self-start rounded-sm border-t pt-3 text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
            >
              {s("upload")}
            </Link>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
