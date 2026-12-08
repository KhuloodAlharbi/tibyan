import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Decision, Request } from "@/components/brand/elements";
import { roleHome, roles } from "@/config/roles";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { AuthHeading } from "./auth-ui";

const ROLE_ICONS = { employee: Request, officer: Decision } as const;

/** "How will you use Tibyan?" One card per role, each a plain link. */
export function RoleChoice() {
  const t = useTranslations("auth.getStarted");

  return (
    <>
      <AuthHeading title={t("title")} description={t("description")} />
      <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        {roles.map((role) => {
          const Icon = ROLE_ICONS[role];
          return (
            <li key={role}>
              <Link
                href={roleHome[role]}
                data-ocid={`get_started.${role}`}
                className={cn(
                  "group border-input relative flex h-full flex-col items-start gap-2 rounded-xl border p-4 text-start transition-colors",
                  "hover:border-primary hover:bg-secondary focus-visible:ring-ring/40 outline-none focus-visible:ring-[3px]",
                )}
              >
                <Icon className="size-8" label={null} />
                <span className="font-semibold">
                  {t(`roles.${role}.title`)}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t(`roles.${role}.description`)}
                </span>
                <ArrowRight
                  aria-hidden
                  className="text-muted-foreground group-hover:text-primary absolute end-3 top-3 size-4 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
