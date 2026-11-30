import { Gavel, ScanSearch, UserRound } from "lucide-react";

import { cn } from "@/lib/utils";

import { RoleColumn, RoleColumnProps } from "../../ui/role-column";
import { Section } from "../../ui/section";
import { StatusBadge } from "../../ui/status-badge";

interface RolesProps {
  id?: string;
  title?: string | false;
  description?: string | false;
  columns?: RoleColumnProps[] | false;
  className?: string;
}

const DEFAULT_COLUMNS: RoleColumnProps[] = [
  {
    step: 1,
    name: "Bank employee",
    icon: <UserRound className="size-4" />,
    description: "Submits the request and fixes what the AI flags.",
    status: <StatusBadge status="draft" />,
    features: [
      "Outsourcing or new-product request form",
      "Service type, criticality, hosting location and sub-contractors",
      "Sees each flagged gap with its regulation",
      "Tracks status from draft to decision",
    ],
  },
  {
    step: 2,
    name: "AI review",
    icon: <ScanSearch className="size-4" />,
    description: "Checks the request against the regulations. Advisory only.",
    status: <StatusBadge status="ai-running" />,
    features: [
      "Every finding cites its regulation and clause",
      "Gaps link to their source",
      "Sends the request back for revision or on to compliance",
      "Never approves or rejects on its own",
    ],
    variant: "glow-brand",
  },
  {
    step: 3,
    name: "Compliance officer",
    icon: <Gavel className="size-4" />,
    description: "Reviews the cited findings and decides.",
    status: <StatusBadge status="with-officer" />,
    features: [
      "Review queue of incoming requests",
      "Request name, ID and AI findings on one page",
      "One decision control per request",
      "Analytics on volumes and common gap types",
    ],
  },
];

/** Launch UI Pricing section, reused as "two roles" / How it works. */
export default function Roles({
  id = "how-it-works",
  title = "Two roles. One review.",
  description = "The employee prepares the request, the AI checks it against the regulations, and the compliance officer makes the call.",
  columns = DEFAULT_COLUMNS,
  className,
}: RolesProps) {
  return (
    <Section id={id} className={cn(className)}>
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-12">
        {(title || description) && (
          <div className="flex flex-col items-center gap-4 px-4 text-center sm:gap-8">
            {title && (
              <h2 className="text-3xl leading-tight font-semibold sm:text-5xl sm:leading-tight">
                {title}
              </h2>
            )}
            {description && (
              <p className="text-md text-muted-foreground max-w-[640px] font-medium sm:text-xl">
                {description}
              </p>
            )}
          </div>
        )}
        {columns !== false && columns.length > 0 && (
          <div className="max-w-container mx-auto grid grid-cols-1 gap-8 md:grid-cols-3">
            {columns.map((column) => (
              <RoleColumn key={column.name} {...column} />
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}
