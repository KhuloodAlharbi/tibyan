import { FileText } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** What a [1] or [D1] marker in an answer points to. */
export type Marker = { kind: "source" | "highlight"; index: number };

interface ListItem {
  text: string;
  children: Block[];
}
type Block =
  | { type: "heading"; level: number; text: string }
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
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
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

/** An answer from the API. Text only: HTML in it is never run. */
export function AnswerText({
  text,
  counts,
  selected,
  markerLabel,
  onSelect,
  sections = false,
  collapsedHeadings = [],
  foldableHeadings = [],
}: {
  text: string;
  /** How many sources and highlights exist; other markers stay as text */
  counts: Record<Marker["kind"], number>;
  selected: Marker | null;
  markerLabel: (marker: Marker) => string;
  onSelect: (marker: Marker) => void;
  /** A long text: its "##" sections stand out from their "###" parts */
  sections?: boolean;
  /** Trusted section names supplied by the caller, never arbitrary HTML. */
  collapsedHeadings?: string[];
  /** Trusted section names that can be folded, shown open at first. */
  foldableHeadings?: string[];
}) {
  function inline(content: string): ReactNode[] {
    return content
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
        const markers = part
          .slice(1, -1)
          .split(",")
          .map((raw): Marker => {
            const id = raw.trim();
            return {
              kind: id.startsWith("D") ? "highlight" : "source",
              index: Number(id.replace("D", "")) - 1,
            };
          });
        if (markers.some((m) => m.index < 0 || m.index >= counts[m.kind])) {
          return part;
        }
        return (
          <Fragment key={i}>
            {markers.map((marker) => {
              const on =
                selected?.kind === marker.kind &&
                selected.index === marker.index;
              return (
                <button
                  key={`${marker.kind}${marker.index}`}
                  type="button"
                  aria-label={markerLabel(marker)}
                  aria-pressed={on}
                  onClick={() => onSelect(marker)}
                  className={cn(
                    "focus-visible:ring-ring/40 ms-1 inline-flex h-5 min-w-5 cursor-pointer items-center justify-center gap-0.5 rounded-full px-1.5 align-text-top text-xs font-semibold transition-colors outline-none focus-visible:ring-[3px]",
                    on
                      ? "bg-brand-navy text-white"
                      : "bg-compliant-tint text-compliant-foreground hover:bg-brand-teal hover:text-brand-navy",
                  )}
                >
                  {marker.kind === "highlight" && (
                    <FileText className="size-3" aria-hidden />
                  )}
                  {marker.index + 1}
                </button>
              );
            })}
          </Fragment>
        );
      });
  }

  function render(blocks: Block[]): ReactNode[] {
    const hidden = new Set<number>();
    const named = (names: string[], text: string) =>
      names.some((name) => text === name || text.startsWith(name + " ("));
    return blocks.map((block, i) => {
      if (hidden.has(i)) return null;
      const collapsed = sections && block.type === "heading" && named(collapsedHeadings, block.text);
      const foldable = sections && block.type === "heading" && !collapsed && named(foldableHeadings, block.text);
      if (collapsed || foldable) {
        let end = i + 1;
        while (end < blocks.length) {
          const next = blocks[end];
          if (next.type === "heading" && next.level <= block.level) break;
          hidden.add(end++);
        }
        const body = <div className="mt-3 flex flex-col gap-3">{render(blocks.slice(i + 1, end))}</div>;
        // A document section: same look as its heading, open until folded.
        return foldable
          ? <details key={i} open className="border-t pt-4 first:border-t-0 first:pt-0">
            <summary className="cursor-pointer text-lg font-bold">{inline(block.text)}</summary>
            {body}
          </details>
          : <details key={i} className="rounded-lg border px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold">{inline(block.text)}</summary>
            {body}
          </details>;
      }
      if (block.type === "heading" && sections) {
        return block.level <= 2
          ? <h4 key={i} className="border-t pt-4 text-lg font-bold first:border-t-0 first:pt-0">{inline(block.text)}</h4>
          : <h5 key={i} className="pt-1 text-base font-semibold">{inline(block.text)}</h5>;
      }
      if (block.type === "heading") {
        return (
          <h4 key={i} className="pt-1 text-[17px] font-semibold">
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
              {inline(item.text)}
              {item.children.length > 0 && (
                <div className="mt-2 flex flex-col gap-2">
                  {render(item.children)}
                </div>
              )}
            </li>
          ))}
        </List>
      );
    });
  }

  return (
    <div dir="auto" className="flex flex-col gap-3 text-base leading-7">
      {render(parse(text.split("\n")))}
    </div>
  );
}
