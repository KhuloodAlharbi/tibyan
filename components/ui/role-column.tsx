import { cva, type VariantProps } from "class-variance-authority";
import { CircleCheckBig } from "lucide-react";
import { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Launch UI PricingColumn, reused for the "two roles" section:
 * same frame, glass and glow; the price block becomes a role + step list.
 * The top glow and rule are centered, so they need no RTL handling.
 */
const roleColumnVariants = cva(
  "max-w-container relative flex flex-col gap-6 overflow-hidden rounded-2xl p-8 shadow-xl",
  {
    variants: {
      variant: {
        default: "glass-1 to-transparent",
        "glow-brand":
          "glass-3 from-card/100 to-card/100 after:content-[''] after:absolute after:-top-[128px] after:inset-x-0 after:mx-auto after:h-[128px] after:w-[100%] after:max-w-[960px] after:rounded-[50%] after:bg-brand/40 after:blur-[72px]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface RoleColumnProps
  extends
    React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof roleColumnVariants> {
  /** Already translated, e.g. "Step 1" */
  stepLabel: string;
  name: string;
  /** Brand step illustration shown at the top of the card */
  illustration?: ReactNode;
  icon?: ReactNode;
  description: string;
  /** Optional element under the description, e.g. a StatusBadge */
  status?: ReactNode;
  features: string[];
}

export function RoleColumn({
  stepLabel,
  name,
  illustration,
  icon,
  description,
  status,
  features,
  variant,
  className,
  ...props
}: RoleColumnProps) {
  return (
    <div className={cn(roleColumnVariants({ variant, className }))} {...props}>
      <hr
        className={cn(
          "via-foreground/30 absolute inset-x-[10%] top-0 h-[1px] border-0 bg-linear-to-r from-transparent to-transparent",
          variant === "glow-brand" && "via-brand",
        )}
      />
      <div className="flex flex-col gap-6">
        {illustration && (
          <div className="bg-muted -mx-2 flex items-center justify-center rounded-xl px-6 py-4">
            {illustration}
          </div>
        )}
        <header className="flex flex-col gap-3">
          <span className="text-muted-foreground text-sm font-semibold">
            {stepLabel}
          </span>
          <h3 className="flex items-center gap-2 text-xl font-bold">
            {icon && (
              <span className="text-muted-foreground flex items-center">
                {icon}
              </span>
            )}
            {name}
          </h3>
          <p className="text-muted-foreground text-sm">{description}</p>
          {status && <div>{status}</div>}
        </header>
        <hr className="border-input" />
      </div>
      <ul className="flex flex-col gap-3">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2 text-sm">
            <CircleCheckBig className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            {feature}
          </li>
        ))}
      </ul>
    </div>
  );
}

export { roleColumnVariants };
