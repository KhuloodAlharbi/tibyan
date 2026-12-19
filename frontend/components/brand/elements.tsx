// TIBYAN brand elements: logos, icons, patterns and illustrations.
// tone="light" draws navy (for white backgrounds), tone="navy" draws white.

import { useId } from "react";

/**
 * Accessible name for an element. `label` null = decorative (hidden from
 * screen readers, e.g. next to text that says the same); a string overrides
 * the default English name (pass a translated one in Arabic pages).
 */
type ElementLabel = string | null | undefined;
function svgA11y(label: ElementLabel, fallback: string) {
  return label === null
    ? ({ "aria-hidden": true } as const)
    : ({ "aria-label": label ?? fallback, role: "img" } as const);
}

export function LogoMark({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Circle & check")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <circle cx="40" cy="40" r="26" strokeWidth="4" />
      <path d="m27 40 10 9 18-21" strokeWidth="5" />
    </svg>
  );
}

/**
 * The wordmark set in Thmanyah Sans: sharp at any size. It is live text
 * because the font's license doesn't allow converting it to outlines.
 * Set the height with className; the width follows.
 */
export function Wordmark({
  className = "h-16 w-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="-3 11 237 140"
      fill="currentColor"
      {...svgA11y(label, "TIBYAN")}
      className={`font-sans ${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      {/* The last letter is the dotless noon: the check stands for its dot.
          The kashida before the alef is two tatweels, as in the headlines. */}
      <text
        x="231"
        y="88"
        direction="rtl"
        textAnchor="start"
        fontSize="100"
        fontWeight="700"
      >
        تِبيّــاں
      </text>
      <path
        d="m15 34 10 10 19-21"
        fill="none"
        stroke="currentColor"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-brand-teal"
      />
      <text
        x="116"
        y="149"
        direction="ltr"
        textAnchor="middle"
        fontSize="24"
        fontWeight="500"
        textLength="150"
      >
        TIBYAN
      </text>
    </svg>
  );
}

export function Favicon32({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Favicon · 32px")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

export function Favicon16({
  className = "size-4",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Favicon · 16px")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

export function Request({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Request")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h4" />
    </svg>
  );
}

export function Upload({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Upload document")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M5 15v5h14v-5M12 16V3m-4 4 4-4 4 4" />
    </svg>
  );
}

export function AiCheck({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "AI check")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M8 3H4v4m12-4h4v4M4 17v4h4m12-4v4h-4" />
      <path d="m8 12 3 3 5-6" className="text-brand-teal" />
    </svg>
  );
}

export function Regulation({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Regulation")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M12 5C9 3 5 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-2-1-6-1-9 1v15M6 8h3m-3 4h3m6-4h3m-3 4h3" />
    </svg>
  );
}

export function Gap({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Gap found")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6m0 4h.01" />
    </svg>
  );
}

export function Missing({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Missing information")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M6 3h8l4 4v14H6zM14 3v5h4m-8 4c0-2 4-2 4 0 0 1-2 1-2 3m0 2h.01" />
    </svg>
  );
}

export function Approved({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Approved")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

export function Revision({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Returned for revision")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M8 7H5v-4m0 4a8 8 0 1 1-1 9M8 12h8m-4-4 4 4-4 4" />
    </svg>
  );
}

export function Decision({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Officer decision")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

export function Source({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Source link")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="m10 14 4-4m-5 6-2 2a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2-1 2-2a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0" />
    </svg>
  );
}

export function Analytics({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Analytics")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M4 3v17h17M8 16v-5m5 5V7m5 9v-3" />
    </svg>
  );
}

export function Notification({
  className = "size-8",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Notification")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm5 3a2 2 0 0 0 4 0" />
    </svg>
  );
}

// Pattern ids must be unique per instance: with a shared id every copy
// renders the first copy's pattern (and its color).
export function CheckPattern({
  className = "w-full h-auto",
  tone = "light",
  background = false,
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Fill the parent as a decorative backdrop; tiles keep their size. */
  background?: boolean;
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  const id = `check-tiles-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox={background ? undefined : "0 0 320 160"}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(background
        ? { "aria-hidden": true }
        : svgA11y(label, "Check pattern"))}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <defs>
        <pattern id={id} width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="m12 20 6 6 10-12" opacity="0.06" />
        </pattern>
      </defs>
      <rect
        width={background ? "100%" : 320}
        height={background ? "100%" : 160}
        fill={`url(#${id})`}
        stroke="none"
      />
    </svg>
  );
}

export function DataPattern({
  className = "w-full h-auto",
  tone = "light",
  background = false,
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Fill the parent as a decorative backdrop; tiles keep their size. */
  background?: boolean;
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  const id = `data-tiles-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox={background ? undefined : "0 0 320 160"}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(background
        ? { "aria-hidden": true }
        : svgA11y(label, "Structured data"))}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <defs>
        <pattern id={id} width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0v32" opacity="0.06" />
          <circle
            cx="0"
            cy="0"
            r="2.5"
            fill="currentColor"
            stroke="none"
            opacity="0.06"
          />
        </pattern>
      </defs>
      <rect
        width={background ? "100%" : 320}
        height={background ? "100%" : 160}
        fill={`url(#${id})`}
        stroke="none"
      />
    </svg>
  );
}

/**
 * Hero visual. `animated` adds motion only (see .tb-assess in globals.css):
 * colors, strokes and layout are identical to the static version.
 */
export function Assessment({
  className = "w-full h-auto",
  tone = "light",
  animated = false,
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  animated?: boolean;
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 560 240"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Request → finding → source")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"} ${animated ? "tb-assess" : ""}`}
    >
      <path
        d="M28 66h28m-14-14v28M490 174h28m-14-14v28"
        opacity="0.15"
        data-a="plus"
      />
      <circle cx="275" cy="119" r="83" opacity="0.06" data-a="ring" />
      <circle cx="275" cy="119" r="104" opacity="0.06" data-a="ring-2" />
      <g data-a="doc">
        <rect x="86" y="30" width="154" height="178" rx="8" />
        <path d="M109 53h54m-54 16h101m-101 15h76" />
      </g>
      <g data-a="row-1">
        <rect x="106" y="100" width="114" height="23" rx="3" />
        <path d="M116 112h51" />
      </g>
      <g data-a="row-2">
        <rect x="106" y="136" width="114" height="23" rx="3" />
        <path d="M116 148h66" />
      </g>
      <g data-a="row-3">
        <rect x="106" y="172" width="114" height="20" rx="3" />
        <path d="M116 182h43" />
      </g>
      <path
        d="M220 112h70q12 0 12-12V75q0-12 12-12h28"
        strokeDasharray="4 5"
        data-a="link-1"
      />
      <path
        d="M220 148h53q12 0 12 12v10q0 12 12 12h45"
        strokeDasharray="4 5"
        data-a="link-2"
      />
      <path
        d="M220 182h31q12 0 12-12v-52q0-12 12-12h67"
        strokeDasharray="4 5"
        data-a="link-3"
      />
      <g data-a="card-1">
        <rect x="342" y="44" width="136" height="92" rx="6" />
        <path d="M360 65h57m-57 18h98m-98 13h78m-78 13h90m-90 13h60" />
        <g data-a="badge">
          <circle cx="471" cy="46" r="17" className="fill-brand-navy" />
          <path d="m463 46 6 6 11-13" className="text-brand-teal" />
        </g>
      </g>
      <g data-a="card-2">
        <rect x="342" y="156" width="136" height="47" rx="6" />
        <path d="M359 174h63m-63 13h94" />
      </g>
      <circle
        cx="203"
        cy="112"
        r="5"
        className="text-brand-teal"
        data-a="dot-1"
      />
      <circle cx="203" cy="148" r="5" data-a="dot-2" />
      <circle cx="203" cy="182" r="4" data-a="dot-3" />
      <path
        d="M77 126h171"
        className="text-brand-teal"
        strokeWidth="2.5"
        data-a="scan"
      />
    </svg>
  );
}

export function Submit({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 300 170"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "01 · Employee submits")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <rect x="58" y="20" width="92" height="124" rx="6" />
      <path d="M76 44h46m-46 14h56m-56 14h37M76 99h30m-30 13h47m-47 13h36" />
      <path data-m="nudge" d="M161 40h44m-10-10 10 10-10 10" />
      <g data-m="float">
        <rect x="181" y="72" width="62" height="65" rx="5" />
        <path d="M195 91h34m-34 12h23m-23 12h29" />
      </g>
      <g data-m="badge">
        <circle
          cx="52"
          cy="125"
          r="21"
          className={tone === "navy" ? "fill-brand-navy" : "fill-background"}
        />
        <path d="M52 134v-18m-7 7 7-7 7 7" />
      </g>
    </svg>
  );
}

export function CheckCite({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 300 170"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "02 · AI checks & cites")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <rect x="58" y="20" width="92" height="124" rx="6" />
      <path d="M76 44h46m-46 14h56m-56 14h37M76 99h30m-30 13h47m-47 13h36" />
      <rect x="182" y="66" width="88" height="68" rx="5" />
      <path d="M197 86h42m-42 12h55m-55 12h37" />
      <path d="M149 98h32M46 80h116" />
      <circle cx="135" cy="98" r="8" />
      <path d="m131 98 3 3 5-6" />
      <path d="M163 46h22m-11-11v22" className="text-brand-teal" />
    </svg>
  );
}

export function Officer({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 300 170"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "03 · Officer decides")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <rect x="63" y="28" width="93" height="116" rx="6" />
      <path d="M80 50h56m-56 14h39m-39 14h51m-51 14h32" />
      <g data-m="float">
        <path d="m206 48 39 13v31c0 26-39 48-39 48s-39-22-39-48V61z" />
        <path data-m="pulse" d="m189 90 12 12 23-27" />
      </g>
      <path d="M79 116h39m-39 12h26" />
      <g data-m="badge">
        <circle
          cx="146"
          cy="125"
          r="17"
          className={tone === "navy" ? "fill-brand-navy" : "fill-background"}
        />
        <path d="m139 125 5 5 9-11" className="text-brand-teal" />
      </g>
    </svg>
  );
}

export function NoRequests({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 220 160"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "No requests yet")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M47 132h126" opacity="0.25" />
      <rect x="66" y="29" width="79" height="101" rx="6" />
      <path d="M83 52h43m-43 14h31m-31 14h40" opacity="0.35" />
      <circle
        cx="143"
        cy="108"
        r="22"
        className={tone === "navy" ? "fill-brand-navy" : "fill-background"}
      />
      <path d="M143 98v20m-10-10h20" />
      <path d="M48 48h10m-5-5v10M164 69h10" opacity="0.35" />
    </svg>
  );
}

export function NoGaps({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 220 160"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "No gaps found")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M47 132h126" opacity="0.25" />
      <circle cx="110" cy="77" r="43" />
      <path d="m90 77 15 15 27-32" />
      <path
        d="M47 60h13m-7-6v12M164 95h13m-7-6v12M71 116l4-5m70-71 4-5"
        opacity="0.35"
      />
    </svg>
  );
}

export function ReviewRunning({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 220 160"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "AI review running")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <rect x="69" y="29" width="78" height="100" rx="6" />
      <path d="M84 51h47m-47 14h36m-36 15h45" />
      <path data-m="scan" d="M53 90h109" />
      <circle
        cx="146"
        cy="111"
        r="22"
        className={tone === "navy" ? "fill-brand-navy" : "fill-background"}
      />
      <path
        data-m="turn"
        d="M133 111a13 13 0 0 1 22-9m-3-5 3 5-6 1M159 111a13 13 0 0 1-22 9m3 5-3-5 6-1"
      />
      <path d="M47 132h126" opacity="0.25" />
    </svg>
  );
}

export function Divider({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 320 100"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Signature divider")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path d="M15 50h117m56 0h117" opacity="0.25" />
      <circle cx="160" cy="50" r="19" />
      <path d="m150 50 7 7 13-16" />
    </svg>
  );
}

export function Corner({
  className = "w-full h-auto",
  tone = "light",
  label,
}: {
  className?: string;
  tone?: "light" | "navy";
  /** Accessible name; null = decorative */
  label?: ElementLabel;
}) {
  return (
    <svg
      viewBox="0 0 320 160"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...svgA11y(label, "Curved corner")}
      className={`${className} ${tone === "navy" ? "text-white" : "text-brand-navy"}`}
    >
      <path
        d="M195 27h49q49 0 49 49v49M209 42h30q39 0 39 39v30"
        opacity="0.25"
      />
      <path d="m241 73 11 10 20-23" />
    </svg>
  );
}
