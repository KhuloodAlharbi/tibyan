"use client";

import type { RegulationOption } from "@backend/assistant/types";
import { Check, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { matches } from "@/lib/plain-text";
import { cn } from "@/lib/utils";

export interface RequestOption {
  id: string;
  title: string;
}

/** The request the chat is about. */
export function RequestMenu({
  requests,
  selected,
  onSelect,
}: {
  requests: RequestOption[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const t = useTranslations("assistant.scope");
  const [search, setSearch] = useState("");
  const found = requests.filter((r) => matches(`${r.id} ${r.title}`, search));

  return (
    <Panel label={t("requestTitle")} search={search} onSearch={setSearch}>
      <ul className="flex flex-col">
        {!search && (
          <li>
            <Row on={selected === null} onClick={() => onSelect(null)}>
              {t("noRequest")}
            </Row>
          </li>
        )}
        {found.map((request) => (
          <li key={request.id}>
            <Row
              on={selected === request.id}
              onClick={() => onSelect(request.id)}
            >
              <bdi
                dir="ltr"
                className="text-compliant-foreground shrink-0 text-xs font-semibold"
              >
                {request.id}
              </bdi>
              <bdi className="min-w-0 truncate">{request.title}</bdi>
            </Row>
          </li>
        ))}
      </ul>
      {found.length === 0 && <Empty>{t("noMatch")}</Empty>}
    </Panel>
  );
}

/** The regulations to search. None ticked means all of them. */
export function RegulationMenu({
  regulations,
  selected,
  onSelect,
}: {
  regulations: RegulationOption[];
  selected: string[] | null;
  onSelect: (ids: string[] | null) => void;
}) {
  const t = useTranslations("assistant.scope");
  const [search, setSearch] = useState("");
  const found = regulations.filter((r) => matches(r.title, search));
  const chosen = selected ?? [];

  return (
    <Panel
      label={t("regulationsTitle")}
      search={search}
      onSearch={setSearch}
      footer={
        <Link
          href="/officer/regulations"
          className="text-compliant-foreground focus-visible:ring-ring/40 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
        >
          {t("upload")}
        </Link>
      }
    >
      <ul className="flex flex-col">
        {!search && (
          <li>
            <Row on={chosen.length === 0} onClick={() => onSelect(null)}>
              {t("all")}
            </Row>
          </li>
        )}
        {found.map((regulation) => (
          <li key={regulation.id}>
            <label className="hover:bg-muted flex min-h-10 cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-sm leading-5 transition-colors">
              <Checkbox
                className="mt-0.5"
                checked={chosen.includes(regulation.id)}
                onCheckedChange={(checked) => {
                  const next =
                    checked === true
                      ? [...chosen, regulation.id]
                      : chosen.filter((x) => x !== regulation.id);
                  onSelect(next.length ? next : null);
                }}
              />
              <bdi>{regulation.title}</bdi>
            </label>
          </li>
        ))}
      </ul>
      {found.length === 0 && <Empty>{t("noMatch")}</Empty>}
    </Panel>
  );
}

/** Opens above the question box it belongs to. */
function Panel({
  label,
  search,
  onSearch,
  footer,
  children,
}: {
  label: string;
  search: string;
  onSearch: (value: string) => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("assistant.scope");
  return (
    <div
      role="dialog"
      aria-label={label}
      className="bg-card animate-in fade-in slide-in-from-bottom-2 absolute start-0 bottom-full z-20 mb-2 flex max-h-[min(20rem,38svh)] w-full flex-col overflow-hidden rounded-2xl border shadow-xl duration-200 motion-reduce:animate-none @xl:w-96"
    >
      <div className="flex flex-col gap-2.5 border-b p-3">
        <p className="px-1 text-sm font-semibold">{label}</p>
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            autoFocus
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            // Inside the question's form: Enter must not send it.
            onKeyDown={(event) =>
              event.key === "Enter" && event.preventDefault()
            }
            className="ps-9"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">{children}</div>
      {footer && <div className="border-t px-4 py-3">{footer}</div>}
    </div>
  );
}

function Row({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "hover:bg-muted focus-visible:ring-ring/40 flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-start text-sm transition-colors outline-none focus-visible:ring-[3px]",
        on && "bg-compliant-tint hover:bg-compliant-tint font-medium",
      )}
    >
      {children}
      {on && (
        <Check
          className="text-compliant-foreground ms-auto size-4 shrink-0"
          aria-hidden
        />
      )}
    </button>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground px-3 py-4 text-sm">{children}</p>;
}
