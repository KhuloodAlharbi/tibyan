import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { DataPattern } from "@/components/brand/elements";
import { roleHome, roles } from "@/config/roles";
import { Link } from "@/i18n/navigation";

import { AuthHeading } from "./auth-ui";
import { EmployeePerson, OfficerPerson } from "./role-people";

const PICTURES = { employee: EmployeePerson, officer: OfficerPerson } as const;

/** "How will you use Tibyan?" One big card per role, each a plain link. */
export function RoleChoice() {
  const t = useTranslations("auth.getStarted");

  return (
    <>
      <AuthHeading title={t("title")} description={t("description")} />
      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {roles.map((role) => {
          const Picture = PICTURES[role];
          return (
            <li key={role}>
              <Link
                href={roleHome[role]}
                data-ocid={`get_started.${role}`}
                className="group bg-card hover:border-brand-teal focus-visible:ring-ring/40 flex h-full flex-col overflow-hidden rounded-2xl border shadow-sm transition-[transform,box-shadow,border-color] duration-300 outline-none hover:-translate-y-1 hover:shadow-xl focus-visible:ring-[3px]"
              >
                <span
                  aria-hidden
                  className="section-navy relative flex h-52 items-end justify-center overflow-hidden sm:h-[clamp(11rem,34svh,20rem)]"
                >
                  <DataPattern
                    tone="navy"
                    background
                    className="absolute inset-0 h-full w-full"
                  />
                  <span className="bg-brand-teal/25 absolute -bottom-24 size-56 rounded-full blur-3xl transition-transform duration-500 group-hover:scale-150" />
                  <Picture className="relative h-[88%] w-full" />
                </span>
                <span className="flex flex-1 items-center justify-between gap-4 p-5 sm:p-6">
                  <span className="flex flex-col gap-1.5">
                    <span className="text-xl font-semibold sm:text-2xl">
                      {t(`roles.${role}.title`)}
                    </span>
                    <span className="text-muted-foreground text-base">
                      {t(`roles.${role}.description`)}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="bg-brand-navy group-hover:bg-brand-teal group-hover:text-brand-navy flex size-11 shrink-0 items-center justify-center rounded-full text-white transition-colors duration-300"
                  >
                    <ArrowRight className="size-5 transition-transform duration-300 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
