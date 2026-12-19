import type { Turn } from "./types";

export const MAP_WIDTH = 400;
export const MAP_HEIGHT = 300;

export interface MapNode {
  id: string;
  kind: "question" | "regulation" | "article";
  label: string;
  radius: number;
  /** Best relevance so far, 0 to 1 (articles) */
  score: number | null;
}

export interface MapGraph {
  nodes: MapNode[];
  links: { from: string; to: string }[];
}

/**
 * The conversation as a network: each question links to the articles found
 * for it, and each article to its regulation. It grows with every answer.
 */
export function buildGraph(
  turns: Turn[],
  articleLabel: (source: Turn["sources"][number]) => string,
): MapGraph {
  const nodes = new Map<string, MapNode>();
  const links = new Map<string, MapGraph["links"][number]>();
  const link = (from: string, to: string) =>
    links.set(`${from}>${to}`, { from, to });

  turns.forEach((turn, i) => {
    if (turn.sources.length === 0) return;
    const question = `question:${turn.id}`;
    nodes.set(question, {
      id: question,
      kind: "question",
      label: String(i + 1),
      radius: 11,
      score: null,
    });
    for (const source of turn.sources) {
      const regulation = `regulation:${source.regulation_id}`;
      const score = Math.max(
        source.reranker_score ?? 0,
        nodes.get(source.chunk_id)?.score ?? 0,
      );
      nodes.set(source.chunk_id, {
        id: source.chunk_id,
        kind: "article",
        label: articleLabel(source),
        radius: 5 + 5 * score,
        score,
      });
      if (!nodes.has(regulation)) {
        nodes.set(regulation, {
          id: regulation,
          kind: "regulation",
          label: source.regulation_title_ar || source.regulation_id,
          radius: 12,
          score: null,
        });
      }
      link(question, source.chunk_id);
      link(source.chunk_id, regulation);
    }
  });

  for (const { to } of links.values()) {
    const node = nodes.get(to);
    if (node?.kind === "regulation") {
      node.radius = Math.min(node.radius + 2.5, 28);
    }
  }
  return { nodes: [...nodes.values()], links: [...links.values()] };
}

export type Positions = Record<string, { x: number; y: number }>;

/** Spreads the nodes out: linked ones pull together, all others push apart. */
export function layoutGraph({ nodes, links }: MapGraph): Positions {
  const points = nodes.map((node, i) => {
    // A spiral start gives the same picture every time.
    const angle = i * 2.4;
    const distance = 18 * Math.sqrt(i + 0.5);
    return {
      id: node.id,
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
    };
  });
  const byId = new Map(points.map((point) => [point.id, point]));
  const steps = 250;

  for (let step = 0; step < steps; step++) {
    const heat = 12 * (1 - step / steps);
    const moves = points.map(() => ({ x: 0, y: 0 }));
    const push = (i: number, x: number, y: number) => {
      moves[i].x += x;
      moves[i].y += y;
    };
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const dx = points[i].x - points[j].x;
        const dy = points[i].y - points[j].y;
        const force = 2600 / Math.max(dx * dx + dy * dy, 1);
        const length = Math.hypot(dx, dy) || 1;
        push(i, (dx / length) * force, (dy / length) * force);
        push(j, (-dx / length) * force, (-dy / length) * force);
      }
    }
    for (const { from, to } of links) {
      const a = byId.get(from);
      const b = byId.get(to);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      push(points.indexOf(a), dx * 0.06, dy * 0.06);
      push(points.indexOf(b), -dx * 0.06, -dy * 0.06);
    }
    points.forEach((point, i) => {
      const size = Math.hypot(moves[i].x, moves[i].y) || 1;
      const scale = Math.min(size, heat) / size;
      point.x += moves[i].x * scale;
      point.y += moves[i].y * scale;
    });
  }

  // Fit the result into the map, with room for labels and the zoom buttons.
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const fit = (value: number, values: number[], size: number, pad: number) => {
    const min = Math.min(...values);
    const span = Math.max(...values) - min;
    return span < 1
      ? size / 2
      : pad + ((value - min) / span) * (size - 2 * pad);
  };
  return Object.fromEntries(
    points.map((p) => [
      p.id,
      { x: fit(p.x, xs, MAP_WIDTH, 50), y: fit(p.y, ys, MAP_HEIGHT, 62) },
    ]),
  );
}
