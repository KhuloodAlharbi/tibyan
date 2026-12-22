"use client";

/**
 * The request's path, acted out by the same old pages: they arrive in a mess,
 * are sorted into four documents and read, linked to the regulations, checked
 * one by one, gathered into one stamped file, and returned to the employee. The
 * path is a loop: it leaves in the reading direction, goes down, and comes back
 * to where it began. On phones the steps are a list under the pages.
 */

import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { drawPage, type PageImage } from "@/components/brand/vintage-page";
import { cn } from "@/lib/utils";

const WIDTH = 150;
const HEIGHT = (WIDTH * 620) / 450;
const COUNT = 21;
const DRAWN = 12; // different drawn pages; reused after that
const ASSESS = 3;
const DECIDE = 4;
const LAST = 5;
// Where each step is on the loop: its column, and how far from the middle line
const COLUMN = [0, 1, 2, 2, 1, 0];
const RISE = [0, -40, -18, 22, 42, 42];
const STAY = [2700, 3300, 3300, 3500, 3000]; // ms on each step; the last one stays
const SWEEP = 900; // ms between the first and the last pages setting off
const FLIGHT = 900; // ms from outside to a page's place
const MOVE = 750; // ms from one step's place to the next
const TILT = { x: 54, z: -32 }; // how the finished file lies
const GAP = 4; // between sheets in the file

// From a page of the request to a page of the regulations
const LINKS = [
  [3, 8],
  [1, 11],
  [7, 14],
  [5, 17],
  [3, 14],
  [5, 11],
] as const;
const GAPS = [4, 12]; // pages where something is missing
const UNSURE = [8, 17]; // pages without enough evidence
const MARKERS = ["rgb(46 196 182 / 0.55)", "rgb(255 214 50 / 0.7)"];

/** Out along the top row, and back along the bottom one */
const PLACE = [
  "md:col-start-1 md:row-start-1",
  "md:col-start-2 md:row-start-1",
  "md:col-start-3 md:row-start-1",
  "md:col-start-3 md:row-start-3",
  "md:col-start-2 md:row-start-3",
  "md:col-start-1 md:row-start-3",
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function noise(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

type Pose = {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rz: number;
  s: number;
};
type Sheet = {
  from: Pose;
  now: Pose;
  entering: boolean;
  wait: number;
  // How far the pointer has moved it, and how fast it is moving
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  near: number;
};

export type ProcessStep = { who: string; title: string; description: string };

export function ProcessStage({
  steps,
  documents,
  stamp,
  labels,
  direction,
}: {
  steps: ProcessStep[];
  /** Names of the four documents */
  documents: string[];
  stamp: string;
  labels: { play: string; pause: string; replay: string };
  direction: "ltr" | "rtl";
}) {
  const root = useRef<HTMLDivElement>(null);
  const papers = useRef<(HTMLDivElement | null)[]>([]);
  const markers = useRef<(HTMLDivElement | null)[]>([]);
  const badges = useRef<(HTMLDivElement | null)[]>([]);
  const names = useRef<(HTMLDivElement | null)[]>([]);
  const loop = useRef<SVGPathElement>(null);
  const passed = useRef<SVGPathElement>(null);
  const lines = useRef<(SVGPathElement | null)[]>([]);
  const scan = useRef<HTMLDivElement>(null);
  const seal = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<PageImage[]>([]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const stepNow = useRef(step);
  const playingNow = useRef(playing);
  const changed = useRef<() => void>(undefined);
  const ready = images.length > 0;

  useEffect(() => {
    playingNow.current = playing;
  }, [playing]);
  useEffect(() => {
    if (stepNow.current === step) return;
    stepNow.current = step;
    changed.current?.();
  }, [step]);

  useEffect(() => {
    let cancelled = false;
    const made: PageImage[] = [];
    async function draw() {
      await document.fonts?.ready;
      for (let i = 0; i < DRAWN && !cancelled; i++) {
        const page = await drawPage(i);
        if (page) made.push(page);
        // Lets the browser answer between pages.
        await new Promise((next) => setTimeout(next));
      }
      if (!cancelled) setImages([...made]);
    }
    void draw();
    return () => {
      cancelled = true;
      made.forEach((page) => URL.revokeObjectURL(page.src));
    };
  }, []);

  useEffect(() => {
    const box = root.current;
    if (!box || !ready) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sin = Math.sin((TILT.x * Math.PI) / 180);
    // Everything is worked out from left to right, then mirrored if needed.
    const mirrored = direction === "rtl";
    const turn = mirrored ? -1 : 1;

    let width = 0;
    let height = 0;
    let wide = true;
    let u = 1;
    let margin = 0; // from the stage to the edge of the screen
    const across = (x: number) => (mirrored ? width - x : x);
    /** Fills the loop up to the current step. */
    function fillTrack() {
      const line = passed.current;
      if (!line) return;
      const at = stepNow.current;
      const whole = line.getTotalLength() || 1;
      const column = width / 3;
      const gone = at < 3 ? at * column : whole - (LAST - at) * column;
      line.style.strokeDashoffset = String(1 - gone / whole);
    }
    /** The loop: from the first step all the way round to the last one. */
    function drawTrack() {
      const from = across(width / 6);
      const far = across(width - 24);
      const near = across(24);
      const bend = 28 * (mirrored ? -1 : 1);
      const low = height - 1;
      const way =
        `M${from} 1 H${far - bend} Q${far} 1 ${far} 29 ` +
        `V${low - 28} Q${far} ${low} ${far - bend} ${low} H${from}`;
      passed.current?.setAttribute("d", way);
      fillTrack();
      loop.current?.setAttribute(
        "d",
        `${way} H${near + bend} Q${near} ${low} ${near} ${low - 28} V29 Q${near} 1 ${near + bend} 1 Z`,
      );
    }
    function measure() {
      width = box!.clientWidth;
      height = box!.clientHeight;
      margin = Math.max(0, (window.innerWidth - width) / 2);
      wide = width >= 700;
      u = Math.min(1, height / (wide ? 470 : 400), width / (wide ? 1000 : 590));
      drawTrack();
    }
    measure();

    let frame = 0;
    let last = 0;
    let clock = 0;
    let since = 0; // ms on this step
    let started = false;
    let seen = false;
    const shown = [0, 0, 0, 0, 0, 0]; // each step's own extras, faded in and out
    const pointer = { x: 0, y: 0, inside: false };
    let grabbed: Sheet | null = null;

    /** Middle of the group: next to its step, but never cut off. */
    function middleOf(at: number, half: number) {
      if (!wide) return width / 2;
      const x = ((COLUMN[at]! + 0.5) / 3) * width;
      return Math.min(width - half * u, Math.max(half * u, x));
    }

    const lineOf = (at: number) => height / 2 + (wide ? RISE[at]! * u : 0);

    function place(i: number, at: number): Pose {
      const a = noise(i + 1);
      const b = noise(i + 31);
      const c = noise(i + 61);
      const mid = lineOf(at);
      if (at === 0) {
        // Even steps, so random never means all in one corner.
        const px = (0.3 + i * 0.7549) % 1;
        const py = (0.6 + i * 0.5698) % 1;
        return {
          x: (wide ? mix(0.09, 0.44, px) : mix(0.1, 0.9, px)) * width,
          y: mix(0.18, 0.82, py) * height,
          rx: mix(-28, 28, c),
          ry: mix(-38, 38, a),
          rz: mix(-60, 60, b),
          s: 0.72 * u,
        };
      }
      if (at === 1) {
        const level = Math.floor(i / 4);
        return {
          x: middleOf(1, 275) + ((i % 4) - 1.5) * 128 * u + level * 3 * u,
          y: mid - 14 * u - level * 3.5 * u,
          rx: 0,
          ry: 0,
          rz: (a - 0.5) * 7,
          s: 0.74 * u,
        };
      }
      if (at === 2) {
        const mine = i < 8;
        const j = mine ? i : (i - 8) % 12;
        const columns = mine ? 2 : 3;
        const row = Math.floor(j / columns);
        return {
          x: middleOf(2, 310) + ((mine ? -236 : 72) + (j % columns) * 82) * u,
          y: mid + (row - 1.5) * 91 * u,
          rx: 0,
          ry: mine ? 12 : -12,
          rz: (b - 0.5) * 4,
          s: 0.42 * u,
        };
      }
      if (at === ASSESS) {
        const flagged = GAPS.includes(i) || UNSURE.includes(i);
        return {
          x: middleOf(ASSESS, 310) + ((i % 7) - 3) * 80 * u,
          y: mid + (Math.floor(i / 7) - 1) * 116 * u,
          rx: 0,
          ry: 0,
          rz: flagged ? (b > 0.5 ? 5 : -5) : 0,
          s: (flagged ? 0.55 : 0.48) * u,
        };
      }
      if (at === LAST) {
        // Handed back: one straight, tidy file.
        return {
          x: middleOf(LAST, 150) + (i - COUNT / 2) * 1.3 * u,
          y: mid - 22 * u - (i - COUNT / 2) * 1.5 * u,
          rx: 0,
          ry: 0,
          rz: -3 + (a - 0.5) * 1.2,
          s: 1.12 * u,
        };
      }
      return {
        x: middleOf(DECIDE, 195) + (a - 0.5) * 7,
        y: mid + ((COUNT * GAP) / 2 - i * GAP) * sin * u + (b - 0.5) * 5,
        rx: TILT.x,
        ry: 0,
        rz: TILT.z + (c - 0.5) * 7,
        s: 1.12 * u,
      };
    }

    const sheets: Sheet[] = Array.from({ length: COUNT }, (_, i) => ({
      from: place(i, 0),
      now: { ...place(i, 0), x: -9999 },
      entering: true,
      wait: ((0.3 + i * 0.7549) % 1) * SWEEP + Math.random() * 350,
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
      near: 0,
    }));

    /** Every page sets off from where it is now. */
    changed.current = () => {
      fillTrack();
      since = 0;
      started = true;
      sheets.forEach((sheet, i) => {
        // Not here yet: it still comes from outside.
        sheet.entering = stepNow.current === 0 && sheet.now.x < -9000;
        sheet.from =
          sheet.now.x < -9000
            ? { ...place(i, 0), x: -200 * u }
            : { ...sheet.now };
        // A finished file moves as one.
        sheet.wait =
          stepNow.current === LAST
            ? i * 6
            : noise(i + 7 + stepNow.current) * 320;
      });
      if (still.matches) settle();
    };

    /** A page on its way in: thrown, dropped or pushed up. */
    function entry(i: number, to: Pose, p: number): Pose {
      const luck = noise(i + 91);
      const away = Math.pow(1 - p, 3);
      const edge = 190 * u;
      const pose = { ...to };
      const spin = mix(-200, 200, noise(i + 121));
      if (i % 3 === 0) {
        pose.x = mix(to.x, -edge - margin, away);
        pose.y =
          mix(to.y, height * mix(0.35, 1, luck), away) -
          Math.sin(p * Math.PI) * height * mix(0.1, 0.35, luck);
        pose.rz += away * spin * 1.4;
      } else if (i % 3 === 1) {
        const q = clamp((p - 0.6) / 0.4);
        const fall = Math.min(1, (p / 0.6) ** 2);
        pose.x -= (1 - fall) * mix(20, 110, luck) * u;
        pose.y =
          mix(-edge, to.y, fall) + Math.sin(q * Math.PI * 2) * (1 - q) * 24 * u;
        pose.rz += away * spin * 0.45;
      } else {
        const push = 1 + 2.9 * (p - 1) ** 3 + 1.9 * (p - 1) ** 2;
        pose.x -= away * mix(20, 110, luck) * u;
        pose.y = mix(height + edge, to.y, push);
        pose.rz += away * spin * 0.45;
      }
      return pose;
    }

    function draw() {
      const at = stepNow.current;
      let top = "";
      sheets.forEach((sheet, i) => {
        const to = place(i, at);
        const t = clamp(
          (since - sheet.wait) / (sheet.entering ? FLIGHT : MOVE),
        );
        let pose: Pose;
        if (sheet.entering) {
          pose = started && t > 0 ? entry(i, to, t) : { ...to, x: -9999 };
        } else {
          const e = ease(t);
          const f = sheet.from;
          pose = {
            x: mix(f.x, to.x, e),
            y: mix(f.y, to.y, e) - Math.sin(t * Math.PI) * 26 * u,
            rx: mix(f.rx, to.rx, e),
            ry: mix(f.ry, to.ry, e),
            rz: mix(f.rz, to.rz, e),
            s: mix(f.s, to.s, e) * (1 + Math.sin(t * Math.PI) * 0.12),
          };
        }
        sheet.now = pose;
        // Dropped and pushed pages appear on the way, not over the words.
        const fade =
          sheet.entering && i % 3 !== 0 ? clamp((t - 0.12) / 0.25) : 1;

        // Loose pages never lie quite still.
        const loose = at === 0 ? 1 : at >= DECIDE ? 0 : 0.25;
        const wave = clock * mix(0.6, 1, noise(i + 1)) + noise(i + 31) * 6.28;
        const x = pose.x + Math.sin(wave * 0.6) * 9 * loose + sheet.dx;
        const y = pose.y + Math.cos(wave) * 7 * loose + sheet.dy;
        const turned = 1 - sheet.near * 0.9;
        const paper = papers.current[i];
        const transform =
          `translate3d(${(across(x) - WIDTH / 2).toFixed(2)}px, ${(y - HEIGHT / 2).toFixed(2)}px, 0) ` +
          `rotateX(${(pose.rx * turned).toFixed(2)}deg) rotateY(${(pose.ry * turn * turned).toFixed(2)}deg) rotateZ(${(pose.rz * turn * turned).toFixed(2)}deg) ` +
          `scale(${(pose.s * (1 + sheet.near * 0.18)).toFixed(3)})`;
        if (paper) {
          paper.style.transform = transform;
          paper.style.opacity = fade.toFixed(3);
          paper.style.visibility = pose.x < -9000 ? "hidden" : "visible";
          paper.style.zIndex = String(
            sheet === grabbed || (sheet.near > 0.3 && at < DECIDE)
              ? 200
              : 100 + i,
          );
        }
        if (i === COUNT - 1) top = transform;

        // The marker is drawn as a page is read, and stays.
        const marker = markers.current[i];
        if (marker) {
          const read =
            at === 1 ? clamp((since - 1100 - (i % 4) * 330) / 350) : 1;
          marker.style.transform = `scaleX(${(at === 0 ? 0 : ease(read)).toFixed(3)})`;
        }
        const badge = badges.current[i];
        if (badge) {
          const pop = at === ASSESS ? clamp((since - 950 - i * 55) / 220) : 1;
          badge.style.opacity = (shown[ASSESS]! * pop).toFixed(3);
          badge.style.transform = `scale(${(pop < 1 ? 0.4 + pop * 0.75 : 1).toFixed(3)})`;
        }
      });

      names.current.forEach((name, i) => {
        if (!name) return;
        const x = middleOf(1, 275) + (i - 1.5) * 128 * u;
        name.style.opacity = shown[1]!.toFixed(3);
        name.style.transform = `translate(${across(x).toFixed(1)}px, ${(lineOf(1) + 74 * u).toFixed(1)}px) translateX(-50%)`;
      });
      if (scan.current) {
        const p = clamp((since - 900) / 1600);
        const x = middleOf(1, 275) + mix(-255, 255, p) * u;
        const visible = at === 1 && p > 0 && p < 1;
        scan.current.style.opacity = visible ? "1" : "0";
        scan.current.style.height = `${220 * u}px`;
        scan.current.style.transform = `translate(${across(x).toFixed(1)}px, ${(lineOf(1) - 124 * u).toFixed(1)}px)`;
      }
      lines.current.forEach((line, i) => {
        if (!line) return;
        const [a, b] = LINKS[i]!;
        const p = place(a, 2);
        const q = place(b, 2);
        const x1 = across(p.x + 32 * u);
        const x2 = across(q.x - 32 * u);
        const bend = (x1 + x2) / 2;
        line.setAttribute(
          "d",
          `M${x1} ${p.y} C${bend} ${p.y} ${bend} ${q.y} ${x2} ${q.y}`,
        );
        const drawn =
          at === 2 ? ease(clamp((since - 1000 - i * 190) / 520)) : 1;
        line.style.opacity = (shown[2]! * (drawn > 0 ? 1 : 0)).toFixed(3);
        line.style.strokeDashoffset = (1 - drawn).toFixed(3);
      });
      if (seal.current) {
        const p =
          at === LAST ? 1 : at === DECIDE ? clamp((since - 1250) / 380) : 0;
        seal.current.style.opacity = String(clamp(p * 3));
        seal.current.style.transform = `${top} scale(${mix(1.7, 1, 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2).toFixed(3)})`;
      }
    }

    function nearest() {
      let best: Sheet | null = null;
      let distance = 80 * u;
      for (const sheet of sheets) {
        const d = Math.hypot(
          sheet.now.x + sheet.dx - pointer.x,
          sheet.now.y + sheet.dy - pointer.y,
        );
        if (d <= distance) {
          distance = d;
          best = sheet;
        }
      }
      return best;
    }

    function advance(ms: number) {
      const s = ms / 1000;
      const follow = (rate: number) => 1 - Math.exp(-rate * s);
      const at = stepNow.current;
      clock += s;
      if (started) since += ms;
      shown.forEach((value, i) => {
        const goal = i === at && since > 500 ? 1 : 0;
        shown[i] = value + (goal - value) * follow(goal ? 6 : 14);
      });
      const under =
        pointer.inside && at < DECIDE ? (grabbed ?? nearest()) : null;
      for (const sheet of sheets) {
        const toX = sheet === grabbed ? pointer.x - sheet.now.x : 0;
        const toY = sheet === grabbed ? pointer.y - sheet.now.y : 0;
        const stiff = sheet === grabbed ? 260 : 80;
        const damp = sheet === grabbed ? 26 : 12;
        sheet.vx += ((toX - sheet.dx) * stiff - sheet.vx * damp) * s;
        sheet.vy += ((toY - sheet.dy) * stiff - sheet.vy * damp) * s;
        sheet.dx += sheet.vx * s;
        sheet.dy += sheet.vy * s;
        sheet.near += ((sheet === under ? 1 : 0) - sheet.near) * follow(9);
      }
      const stay = STAY[at];
      if (playingNow.current && !grabbed && stay && since > stay) {
        // The clock starts again in changed(), once the step has changed.
        setStep(at + 1);
      }
    }

    /** Reduced motion: the finished picture of the step, at once. */
    function settle() {
      started = true;
      since = 60_000;
      shown.forEach((_, i) => (shown[i] = i === stepNow.current ? 1 : 0));
      draw();
    }

    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      let ms = last ? Math.min(now - last, 60) : 0;
      last = now;
      for (; ms > 0; ms -= 16) advance(Math.min(ms, 16));
      draw();
      box!.style.cursor = grabbed
        ? "grabbing"
        : pointer.inside && stepNow.current < DECIDE && nearest()
          ? "grab"
          : "";
    }
    function run() {
      cancelAnimationFrame(frame);
      last = 0;
      if (!seen) return;
      if (still.matches) {
        setPlaying(false);
        settle();
      } else {
        started = true;
        frame = requestAnimationFrame(tick);
      }
    }

    function track(event: PointerEvent) {
      const area = box!.getBoundingClientRect();
      pointer.x = across(event.clientX - area.left);
      pointer.y = event.clientY - area.top;
      pointer.inside = true;
    }
    function down(event: PointerEvent) {
      if (still.matches || stepNow.current >= DECIDE) return;
      track(event);
      grabbed = nearest();
      if (grabbed) box!.setPointerCapture(event.pointerId);
    }
    function up(event: PointerEvent) {
      grabbed = null;
      if (event.pointerType !== "mouse") pointer.inside = false;
    }
    function leave() {
      if (!grabbed) pointer.inside = false;
    }
    function cancel() {
      grabbed = null;
      pointer.inside = false;
    }
    box.addEventListener("pointermove", track);
    box.addEventListener("pointerdown", down);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointerleave", leave);
    box.addEventListener("pointercancel", cancel);

    draw();
    // Starts when it is in view, and costs nothing while it is not.
    const view = new IntersectionObserver(
      ([entry]) => {
        seen = Boolean(entry?.isIntersecting);
        run();
      },
      { threshold: 0.4 },
    );
    view.observe(box);
    const resized = new ResizeObserver(() => {
      measure();
      draw();
    });
    resized.observe(box);
    still.addEventListener("change", run);
    return () => {
      cancelAnimationFrame(frame);
      view.disconnect();
      resized.disconnect();
      still.removeEventListener("change", run);
      box.removeEventListener("pointermove", track);
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("pointerup", up);
      box.removeEventListener("pointerleave", leave);
      box.removeEventListener("pointercancel", cancel);
    };
  }, [ready, direction]);

  const ended = step === LAST;
  const control = ended
    ? { label: labels.replay, Icon: RotateCcw }
    : playing
      ? { label: labels.pause, Icon: Pause }
      : { label: labels.play, Icon: Play };

  return (
    <div className="flex flex-col items-center px-3 pt-3 pb-5 md:px-0 md:pt-9">
      <div className="relative flex w-full flex-col md:grid md:grid-cols-3">
        <div
          ref={root}
          aria-hidden
          className="relative -mx-3 h-72 touch-pan-y select-none md:col-span-3 md:row-start-2 md:mx-0 md:h-[26rem]"
        >
          <svg className="pointer-events-none absolute inset-0 size-full">
            <g fill="none" strokeWidth="2" className="hidden md:block">
              <path ref={loop} stroke="var(--border)" />
              <path
                ref={passed}
                pathLength={1}
                stroke="var(--brand)"
                strokeDasharray={1}
                style={{ strokeDashoffset: 1 }}
                className="transition-[stroke-dashoffset] duration-1000"
              />
            </g>
            {LINKS.map((_, i) => (
              <path
                key={i}
                ref={(el) => {
                  lines.current[i] = el;
                }}
                pathLength={1}
                strokeDasharray={1}
                fill="none"
                stroke="var(--brand)"
                strokeWidth="1.5"
                style={{ opacity: 0 }}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 isolate [perspective:1400px]">
            {ready &&
              Array.from({ length: COUNT }, (_, i) => {
                const image = images[i % images.length] as PageImage;
                const mark = image.marks[0];
                const verdict = GAPS.includes(i)
                  ? "gap"
                  : UNSURE.includes(i)
                    ? "unsure"
                    : "fine";
                return (
                  <div
                    key={i}
                    ref={(el) => {
                      papers.current[i] = el;
                    }}
                    className="absolute top-0 left-0 will-change-transform"
                    style={{
                      width: WIDTH,
                      height: HEIGHT,
                      visibility: "hidden",
                    }}
                  >
                    <div className="absolute inset-[3px] shadow-[0_6px_16px_rgb(8_18_32/0.35)]" />
                    <div
                      className="absolute inset-0 isolate bg-[length:100%_100%]"
                      style={{ backgroundImage: `url("${image.src}")` }}
                    >
                      {mark && (
                        <div
                          ref={(el) => {
                            markers.current[i] = el;
                          }}
                          className="absolute rounded-[3px] mix-blend-multiply"
                          style={{
                            left: `${mark.x * 100 - 1}%`,
                            top: `${mark.y * 100}%`,
                            width: `${mark.width * 100 + 2}%`,
                            height: `${mark.height * 100}%`,
                            background: MARKERS[i % MARKERS.length],
                            transform: "scaleX(0)",
                            transformOrigin:
                              direction === "rtl" ? "right" : "left",
                          }}
                        />
                      )}
                    </div>
                    <div
                      ref={(el) => {
                        badges.current[i] = el;
                      }}
                      className={cn(
                        "text-brand-navy absolute -end-3 -bottom-3 flex size-14 items-center justify-center rounded-full text-4xl leading-none font-bold shadow-md",
                        verdict === "fine" && "bg-compliant",
                        verdict === "gap" && "bg-review",
                        verdict === "unsure" && "bg-white",
                      )}
                      style={{ opacity: 0 }}
                    >
                      {verdict === "fine" ? (
                        <svg viewBox="0 0 24 24" className="size-8" fill="none">
                          <path
                            d="M5 12.5l4.5 4.5L19 7.5"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : verdict === "gap" ? (
                        "!"
                      ) : (
                        "?"
                      )}
                    </div>
                  </div>
                );
              })}
            <div
              ref={seal}
              className="absolute top-0 left-0"
              style={{ width: WIDTH, height: HEIGHT, opacity: 0, zIndex: 300 }}
            >
              <div className="absolute start-4 bottom-5 flex size-[72px] rotate-[-14deg] flex-col items-center justify-center rounded-full border-[3px] border-double border-[#0e766e] bg-[rgb(46_196_182/0.16)] text-center text-[11px] leading-tight font-bold text-[#0e766e]">
                <svg viewBox="0 0 24 24" className="size-4" fill="none">
                  <path
                    d="M5 12.5l4.5 4.5L19 7.5"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {stamp}
              </div>
            </div>
          </div>
          <div
            ref={scan}
            className="bg-brand pointer-events-none absolute top-0 left-0 z-10 w-0.5 rounded-full shadow-[0_0_24px_6px_rgb(46_196_182/0.55)]"
            style={{ opacity: 0 }}
          />
          {documents.map((name, i) => (
            <div
              key={name}
              ref={(el) => {
                names.current[i] = el;
              }}
              className="text-foreground pointer-events-none absolute top-0 left-0 w-20 text-center text-[11px] leading-tight font-medium md:w-28 md:text-sm"
              style={{ opacity: 0 }}
            >
              {name}
            </div>
          ))}
        </div>

        <ol className="contents">
          {steps.map((item, i) => (
            <li key={item.title} className={cn("relative z-10", PLACE[i])}>
              <button
                type="button"
                aria-current={i === step ? "step" : undefined}
                onClick={() => {
                  setPlaying(false);
                  setStep(i);
                }}
                className={cn(
                  "focus-visible:ring-ring/60 flex size-full items-start gap-4 rounded-xl p-2 text-start outline-none focus-visible:ring-[3px] md:items-center md:gap-3 md:px-6 md:py-0 md:text-center",
                  // The numbers sit on the loop, with the words outside it.
                  i < 3 ? "md:flex-col-reverse" : "md:flex-col",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "relative flex size-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums transition-colors duration-300",
                    i < 3 ? "md:-mb-[18px]" : "md:-mt-[18px]",
                    i <= step
                      ? "bg-brand text-brand-foreground border-transparent"
                      : "bg-background text-muted-foreground",
                    i === step && "ring-brand/30 ring-4",
                  )}
                >
                  {i + 1}
                </span>
                <span
                  className={cn(
                    "flex flex-col gap-1 transition-opacity duration-300",
                    i !== step && "opacity-70",
                  )}
                >
                  <span className="text-brand text-xs font-medium">
                    {item.who}
                  </span>
                  <span className="font-semibold">{item.title}</span>
                  <span className="text-muted-foreground text-sm">
                    {item.description}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <button
        type="button"
        onClick={() => {
          if (ended) setStep(0);
          setPlaying(ended || !playing);
        }}
        className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring/60 mt-4 flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors outline-none focus-visible:ring-[3px]"
      >
        <control.Icon aria-hidden className="size-4" />
        {control.label}
      </button>
    </div>
  );
}
