import { Gavel, ScanSearch, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import { CheckCite, Officer, Submit } from "../../brand/elements";
import { StatusBadge } from "../../brand/status-badge";
import { RoleColumn } from "../../ui/role-column";
import { Section } from "../../ui/section";

const ILLUSTRATION = "h-auto w-full max-w-[260px]";

/** Launch UI Pricing section, reused as "two roles" / How it works. */
export default function Roles({ className }: { className?: string }) {
  const t = useTranslations("roles");
  const features = (key: "employee" | "ai" | "officer") =>
    (["f1", "f2", "f3", "f4"] as const).map((f) => t(`${key}.${f}`));

  return (
    <Section id="how-it-works" className={cn(className)}>
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-12">
        <div className="flex flex-col items-center gap-4 px-4 text-center sm:gap-8">
          <h2 className="tb-headline text-3xl leading-tight font-semibold sm:text-5xl sm:leading-tight">
            {t("title")}
          </h2>
          <p className="tb-reading text-md text-muted-foreground max-w-[640px] font-medium sm:text-xl">
            {t("description")}
          </p>
        </div>
        <div className="max-w-container mx-auto grid grid-cols-1 gap-8 md:grid-cols-3">
          <RoleColumn
            stepLabel={t("step", { step: "1" })}
            name={t("employee.name")}
            illustration={<Submit className={ILLUSTRATION} label={null} />}
            icon={<UserRound className="size-4" />}
            description={t("employee.description")}
            status={<StatusBadge status="draft" />}
            features={features("employee")}
          />
          <RoleColumn
            stepLabel={t("step", { step: "2" })}
            name={t("ai.name")}
            illustration={<CheckCite className={ILLUSTRATION} label={null} />}
            icon={<ScanSearch className="size-4" />}
            description={t("ai.description")}
            status={<StatusBadge status="ai-running" />}
            features={features("ai")}
            variant="glow-brand"
          />
          <RoleColumn
            stepLabel={t("step", { step: "3" })}
            name={t("officer.name")}
            illustration={<Officer className={ILLUSTRATION} label={null} />}
            icon={<Gavel className="size-4" />}
            description={t("officer.description")}
            status={<StatusBadge status="with-officer" />}
            features={features("officer")}
          />
        </div>
      </div>
    </Section>
  );
}
