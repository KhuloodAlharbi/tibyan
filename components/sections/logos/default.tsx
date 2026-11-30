import { siteConfig } from "@/config/site";

import { Section } from "../../ui/section";

interface LogosProps {
  title?: string;
  /** Regulation names, text only (no official logos) */
  regulations?: string[];
  className?: string;
}

/**
 * Launch UI "logos" row, reused as "regulations covered".
 * Renders nothing until the list in siteConfig.regulations is filled in,
 * so no unverified regulation name ever ships.
 */
export default function Logos({
  title = "Assessed against",
  regulations = siteConfig.regulations,
  className,
}: LogosProps) {
  if (regulations.length === 0) return null;

  return (
    <Section className={className}>
      <div className="max-w-container mx-auto flex flex-col items-center gap-8 text-center">
        <h2 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
          {title}
        </h2>
        <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
          {regulations.map((name) => (
            <li
              key={name}
              className="text-foreground text-base font-semibold sm:text-lg"
            >
              {name}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
