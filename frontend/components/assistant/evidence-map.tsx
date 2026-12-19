"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { type PointerEvent, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  layoutGraph,
  MAP_HEIGHT,
  MAP_WIDTH,
  type MapGraph,
  type MapNode,
  type Positions,
} from "@/lib/assistant/map-layout";
import { cn } from "@/lib/utils";

const HOME = { x: 0, y: 0, zoom: 1 };
const short = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const relevanceColor = (score: number | null) =>
  `color-mix(in oklab, var(--tb-teal) ${Math.round((score ?? 0) * 100)}%, var(--tb-navy))`;

/**
 * Network of the questions, the articles found and their regulations.
 * Drag a circle to move it, drag the background to look around.
 */
export function EvidenceMap({
  graph,
  current,
  selected,
  onSelect,
}: {
  graph: MapGraph;
  /** Ids that belong to the answer on show; the rest are faded */
  current: Set<string>;
  /** chunk_id of the open source */
  selected: string | null;
  onSelect: (chunkId: string) => void;
}) {
  const t = useTranslations("assistant.map");
  const svgRef = useRef<SVGSVGElement>(null);
  const laidOut = useMemo(() => layoutGraph(graph), [graph]);
  const [moved, setMoved] = useState<Positions>({});
  const [view, setView] = useState(HOME);
  const drag = useRef<{ id: string | null; x: number; y: number } | null>(null);

  const at = (id: string) => moved[id] ?? laidOut[id];
  const toMap = (event: PointerEvent) => {
    const box = svgRef.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * MAP_WIDTH,
      y: ((event.clientY - box.top) / box.height) * MAP_HEIGHT,
    };
  };

  function startDrag(event: PointerEvent, id: string | null) {
    event.stopPropagation();
    svgRef.current?.setPointerCapture(event.pointerId);
    drag.current = { id, ...toMap(event) };
  }

  function moveDrag(event: PointerEvent) {
    const from = drag.current;
    if (!from) return;
    const to = toMap(event);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    drag.current = { ...from, ...to };
    if (from.id === null) {
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    } else {
      const id = from.id;
      setMoved((all) => {
        const start = all[id] ?? laidOut[id];
        return {
          ...all,
          [id]: { x: start.x + dx / view.zoom, y: start.y + dy / view.zoom },
        };
      });
    }
  }

  const zoomBy = (factor: number) =>
    setView((v) => {
      const zoom = Math.min(4, Math.max(0.5, v.zoom * factor));
      const scale = zoom / v.zoom;
      return {
        zoom,
        x: MAP_WIDTH / 2 - (MAP_WIDTH / 2 - v.x) * scale,
        y: MAP_HEIGHT / 2 - (MAP_HEIGHT / 2 - v.y) * scale,
      };
    });

  const name = (node: MapNode) =>
    node.kind === "question"
      ? t("question", { number: node.label })
      : node.label;

  return (
    <figure className="flex flex-col gap-2">
      <div className="bg-info-tint/60 relative overflow-hidden rounded-xl">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          role="group"
          aria-label={t("label")}
          onPointerDown={(event) => startDrag(event, null)}
          onPointerMove={moveDrag}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          className="block aspect-4/3 w-full cursor-grab touch-none active:cursor-grabbing"
        >
          <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
            {graph.links.map(({ from, to }) => {
              const [a, b] = [at(from), at(to)];
              const on = selected === from || selected === to;
              const lit = current.has(from) && current.has(to);
              return (
                <line
                  key={`${from}>${to}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  strokeWidth={on ? 2 : 1}
                  className={cn(
                    on ? "stroke-brand-teal" : "stroke-brand-navy",
                    on ? "opacity-100" : lit ? "opacity-35" : "opacity-10",
                  )}
                />
              );
            })}
            {graph.nodes.map((node) => {
              const { x, y } = at(node.id);
              const isArticle = node.kind === "article";
              const on = node.id === selected;
              return (
                <g
                  key={node.id}
                  transform={`translate(${x} ${y})`}
                  {...(isArticle && {
                    role: "button",
                    tabIndex: 0,
                    "aria-label": name(node),
                    "aria-pressed": on,
                    onKeyDown: (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelect(node.id);
                      }
                    },
                  })}
                  onPointerDown={(event) => {
                    startDrag(event, node.id);
                    if (isArticle) onSelect(node.id);
                  }}
                  className={cn(
                    "group outline-none",
                    isArticle ? "cursor-pointer" : "cursor-move",
                    !current.has(node.id) && "opacity-35",
                  )}
                >
                  <title>{name(node)}</title>
                  {isArticle && (
                    <circle
                      r={node.radius + 5}
                      className={cn(
                        "fill-brand-teal/25 group-focus-visible:opacity-100",
                        !on && "opacity-0",
                      )}
                    />
                  )}
                  {node.kind === "question" ? (
                    <rect
                      x={-node.radius}
                      y={-node.radius}
                      width={node.radius * 2}
                      height={node.radius * 2}
                      rx={6}
                      className="fill-brand-navy"
                    />
                  ) : (
                    <circle
                      r={node.radius}
                      strokeWidth={2}
                      className={cn(
                        "stroke-white",
                        node.kind === "regulation" && "fill-review",
                      )}
                      style={
                        isArticle
                          ? { fill: relevanceColor(node.score) }
                          : undefined
                      }
                    />
                  )}
                  <text
                    textAnchor="middle"
                    y={node.kind === "question" ? 4 : node.radius + 11}
                    className={cn(
                      "pointer-events-none text-[9px] select-none",
                      node.kind === "question"
                        ? "fill-white text-[11px] font-semibold"
                        : "fill-brand-navy",
                      (on || node.kind === "regulation") && "font-semibold",
                    )}
                  >
                    {short(node.label, node.kind === "regulation" ? 26 : 16)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
        <div className="absolute end-2 top-2 flex gap-1">
          {(
            [
              ["zoomIn", Plus, () => zoomBy(1.3)],
              ["zoomOut", Minus, () => zoomBy(1 / 1.3)],
              [
                "reset",
                RotateCcw,
                () => {
                  setView(HOME);
                  setMoved({});
                },
              ],
            ] as const
          ).map(([key, Icon, onClick]) => (
            <Button
              key={key}
              variant="outline"
              size="icon"
              aria-label={t(key)}
              onClick={onClick}
              className="size-8"
            >
              <Icon aria-hidden />
            </Button>
          ))}
        </div>
      </div>
      <figcaption className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="bg-brand-navy size-3 rounded-[3px]" aria-hidden />
          {t("legend.question")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-review size-3 rounded-full" aria-hidden />
          {t("legend.regulation")}
        </span>
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="from-brand-navy to-brand-teal h-2 w-12 rounded-full bg-linear-to-r rtl:bg-linear-to-l"
          />
          {t("legend.article")}
        </span>
      </figcaption>
    </figure>
  );
}
