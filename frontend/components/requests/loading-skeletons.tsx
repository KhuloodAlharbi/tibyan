import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

/** A gray placeholder block that gently pulses while data loads. */
function Bar({ className }: { className?: string }) {
  return <div className={cn("bg-muted animate-pulse rounded-md", className)} />;
}

/** Shown in place of My requests' table while the requests load. */
export function RequestsTableSkeleton() {
  const t = useTranslations("requests.list");
  return (
    <section
      role="status"
      aria-label={t("loading")}
      className="bg-card border-border overflow-hidden rounded-2xl border"
    >
      <div className="bg-muted/60 h-11" />
      <div className="divide-border divide-y">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-6 px-6 py-4">
            <Bar className="h-4 w-16" />
            <Bar className="h-4 flex-1" />
            <Bar className="hidden h-4 w-32 sm:block" />
            <Bar className="hidden h-4 w-24 md:block" />
            <Bar className="h-6 w-28 rounded-full" />
            <Bar className="h-4 w-20" />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Shown while a request's detail page loads. */
export function RequestDetailSkeleton() {
  const t = useTranslations("requests.detail");
  return (
    <div
      role="status"
      aria-label={t("loading")}
      className="mx-auto flex max-w-5xl flex-col gap-6 px-4 pt-3 pb-8 sm:px-8"
    >
      <Bar className="h-4 w-28" />
      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <Bar className="h-5 w-20" />
          <Bar className="h-6 w-28 rounded-full" />
        </div>
        <Bar className="h-8 w-2/3" />
      </div>
      <section className="bg-card border-border flex flex-col gap-4 rounded-2xl border p-6 sm:p-8">
        <Bar className="h-5 w-24" />
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[12rem_1fr] sm:gap-4">
            <Bar className="h-4 w-28" />
            <Bar className="h-4 w-full" />
          </div>
        ))}
      </section>
      <section className="bg-card border-border flex flex-col gap-4 rounded-2xl border p-6 sm:p-8">
        <Bar className="h-5 w-40" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Bar key={i} className="h-9 w-36 rounded-full" />
          ))}
        </div>
        <Bar className="h-[50vh] w-full rounded-xl" />
      </section>
    </div>
  );
}
