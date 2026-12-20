"use client";

import type { AssistantSource } from "@backend/assistant/types";
import { useTranslations } from "next-intl";
import { Fragment, type ReactNode, useState } from "react";

import { cn } from "@/lib/utils";

import { CitationMarker } from "./citation-marker";

/** What a [1] or [D1] marker in an answer points to. */
export type Marker = { kind: "source" | "highlight"; index: number };

interface ListItem {
  text: string;
  children: Block[];
}
type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; start: number; items: ListItem[] };

const LIST_ITEM = /^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/;

/** Headings, paragraphs and nested lists: what the API is asked to send. */
function parse(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: "heading", text: heading[1] });
      i++;
      continue;
    }
    const first = LIST_ITEM.exec(line);
    if (first) {
      const indent = first[1].length;
      const ordered = first[3] !== undefined;
      const items: ListItem[] = [];
      while (i < lines.length) {
        const item = LIST_ITEM.exec(lines[i]);
        if (
          !item ||
          item[1].length !== indent ||
          (item[3] !== undefined) !== ordered
        ) {
          break;
        }
        i++;
        const nested: string[] = [];
        while (
          i < lines.length &&
          (lines[i].trim()
            ? lines[i].search(/\S/) > indent
            : (lines[i + 1] ?? "").search(/\S/) > indent)
        ) {
          nested.push(lines[i++]);
        }
        items.push({ text: item[4], children: parse(nested) });
        // Blank lines between items don't end the list.
        let next = i;
        while (next < lines.length && !lines[next].trim()) next++;
        if (next < lines.length && LIST_ITEM.test(lines[next])) i = next;
      }
      blocks.push({
        type: "list",
        ordered,
        start: Number(first[3] ?? 1),
        items,
      });
      continue;
    }
    const paragraph = [line.trim()];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !LIST_ITEM.test(lines[i]) &&
      !/^#{1,6}\s/.test(lines[i])
    ) {
      paragraph.push(lines[i++].trim());
    }
    blocks.push({ type: "paragraph", text: paragraph.join(" ") });
  }
  return blocks;
}

/** A long answer shows this many list items; the rest are one click away. */
const ITEM_LIMIT = 7;
const MORE = { type: "more" } as const;

/**
 * The blocks to show while the answer is collapsed: the first ITEM_LIMIT
 * list items (a heading stays only with items under it), then a "show more"
 * marker where the rest begins. Text outside lists is always kept.
 */
function collapse(blocks: Block[]) {
  const total = blocks.reduce(
    (n, block) => (block.type === "list" ? n + block.items.length : n),
    0,
  );
  // Hiding one item isn't worth a button.
  if (total - ITEM_LIMIT < 2) return { shown: blocks, hidden: 0 };

  const shown: (Block | typeof MORE)[] = [];
  let left = ITEM_LIMIT;
  let cut = false;
  for (const block of blocks) {
    if (block.type === "list") {
      if (left >= block.items.length) {
        left -= block.items.length;
        shown.push(block);
        continue;
      }
      if (left > 0) {
        shown.push({ ...block, items: block.items.slice(0, left) });
        left = 0;
      }
      if (!cut) shown.push(MORE);
      cut = true;
    } else if (block.type === "heading" && left === 0) {
      if (!cut) shown.push(MORE);
      cut = true;
    } else {
      shown.push(block);
    }
  }
  return { shown, hidden: total - ITEM_LIMIT };
}

const MARKER_GROUP = String.raw`\[D?\d+(?:,\s*D?\d+)*\]`;
// A marker group followed by closing punctuation: "… الخدمة [1]."
const BEFORE_PUNCTUATION = new RegExp(
  String.raw`\s*(${MARKER_GROUP})\s*([.!?؟،;:])`,
  "g",
);
// A marker group that ends the text (after punctuationFirst has run).
const TRAILING_GROUP = new RegExp(String.raw`\s*(${MARKER_GROUP})\s*$`);

/**
 * Punctuation comes before the marker: "… الخدمة [1]." becomes
 * "… الخدمة. [1]". In right-to-left text the marker then sits at the line's
 * end instead of splitting the sentence from its full stop.
 */
function punctuationFirst(text: string) {
  return text.replace(BEFORE_PUNCTUATION, "$2 $1");
}

/** "[1, 2]" -> markers. Indexes are 0-based, like the arrays they point to. */
function parseMarkers(group: string): Marker[] {
  return group
    .slice(1, -1)
    .split(",")
    .map((raw): Marker => {
      const id = raw.trim();
      return {
        kind: id.startsWith("D") ? "highlight" : "source",
        index: Number(id.replace("D", "")) - 1,
      };
    });
}

/** An answer from the API. Text only: HTML in it is never run. */
export function AnswerText({
  text,
  counts,
  sources,
  selected,
  markerLabel,
  onSelect,
}: {
  text: string;
  /** The passages [1], [2], … point to: shown in each marker's preview card */
  sources: AssistantSource[];
  /** How many sources and highlights exist; other markers stay as text */
  counts: Record<Marker["kind"], number>;
  selected: Marker | null;
  markerLabel: (marker: Marker) => string;
  onSelect: (marker: Marker) => void;
}) {
  const t = useTranslations("assistant.answer");
  const [expanded, setExpanded] = useState(false);

  // Markers that point at nothing stay as plain text.
  const isValid = (markers: Marker[]) =>
    markers.every((m) => m.index >= 0 && m.index < counts[m.kind]);

  /** The marker group that ends an item, if it will be drawn as buttons. */
  function endMarker(text: string): string | null {
    const group = TRAILING_GROUP.exec(text)?.[1];
    if (!group || !isValid(parseMarkers(group))) return null;
    return group.replace(/\s/g, "");
  }

  function inline(content: string): ReactNode[] {
    return punctuationFirst(content)
      .split(/(\*\*[^*]+\*\*|\[D?\d+(?:,\s*D?\d+)*\])/)
      .map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return (
            <strong key={i} className="font-semibold">
              {inline(part.slice(2, -2))}
            </strong>
          );
        }
        if (!/^\[D?\d/.test(part)) return part;
        const markers = parseMarkers(part);
        if (!isValid(markers)) return part;
        return (
          <Fragment key={i}>
            {markers.map((marker) => {
              const on =
                selected?.kind === marker.kind &&
                selected.index === marker.index;
              return (
                <CitationMarker
                  key={`${marker.kind}${marker.index}`}
                  marker={marker}
                  label={markerLabel(marker)}
                  active={on}
                  source={
                    marker.kind === "source"
                      ? (sources[marker.index] ?? null)
                      : null
                  }
                  onSelect={onSelect}
                />
              );
            })}
          </Fragment>
        );
      });
  }

  /**
   * Items in a row that cite the same sources show the marker once, after
   * the last of them: an item drops its marker when the next item ends with
   * the same one. Items with nested lists are left alone.
   */
  function withoutSharedMarker(items: ListItem[], j: number): string {
    const text = punctuationFirst(items[j].text);
    const next = items[j + 1];
    if (items[j].children.length > 0 || !next || next.children.length > 0) {
      return text;
    }
    const mine = endMarker(text);
    if (mine && mine === endMarker(punctuationFirst(next.text))) {
      return text.replace(TRAILING_GROUP, "");
    }
    return text;
  }

  function renderBlock(block: Block, i: number): ReactNode {
    if (block.type === "heading") {
      return (
        <h4
          key={i}
          className="text-compliant-foreground pt-2 text-[15px] font-semibold"
        >
          {inline(block.text)}
        </h4>
      );
    }
    if (block.type === "paragraph") {
      return <p key={i}>{inline(block.text)}</p>;
    }
    const List = block.ordered ? "ol" : "ul";
    return (
      <List
        key={i}
        start={block.ordered ? block.start : undefined}
        className={cn(
          "marker:text-muted-foreground flex flex-col gap-2 ps-6",
          block.ordered ? "list-decimal" : "list-disc",
        )}
      >
        {block.items.map((item, j) => (
          <li key={j} className="ps-1">
            {inline(withoutSharedMarker(block.items, j))}
            {item.children.length > 0 && (
              <div className="mt-2 flex flex-col gap-2">
                {render(item.children)}
              </div>
            )}
          </li>
        ))}
      </List>
    );
  }

  function render(blocks: Block[]): ReactNode[] {
    return blocks.map(renderBlock);
  }

  const blocks = parse(text.split("\n"));
  const { shown, hidden } = collapse(blocks);

  return (
    <div dir="auto" className="flex flex-col gap-3 text-base leading-7">
      {expanded || hidden === 0
        ? render(blocks)
        : shown.map((block, i) =>
            block.type === "more" ? (
              <ShowMore
                key="more"
                label={t("showMore", { count: hidden })}
                onClick={() => setExpanded(true)}
              />
            ) : (
              renderBlock(block, i)
            ),
          )}
      {expanded && hidden > 0 && (
        <ShowMore label={t("showLess")} onClick={() => setExpanded(false)} />
      )}
    </div>
  );
}

function ShowMore({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-compliant-foreground focus-visible:ring-ring/40 cursor-pointer self-start rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
    >
      {label}
    </button>
  );
}
