import type { RequestSummary } from "@backend/requests/types";
import { Eye } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AUTH_PRIMARY } from "@/components/auth/auth-ui";
import { NoRequests } from "@/components/brand/elements";
import { StatusBadge } from "@/components/brand/status-badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";

/** Requests, newest first. Employees can continue an unfinished one. */
export function RequestsTable({
  requests,
  officer = false,
  unread = [],
}: {
  requests: RequestSummary[];
  /** Links to the officer's page of each request */
  officer?: boolean;
  /** Ids marked with a blue dot */
  unread?: string[];
}) {
  const t = useTranslations("requests.list");
  const locale = useLocale();

  if (requests.length === 0) {
    return (
      <section className="bg-card border-border flex flex-col items-center gap-4 rounded-2xl border px-6 py-14 text-center">
        <NoRequests className="h-auto w-48" label={null} />
        <h2 className="text-lg font-semibold">{t("empty.title")}</h2>
        <p className="text-muted-foreground max-w-sm text-sm">
          {t("empty.body")}
        </p>
        <Button asChild size="lg" className={AUTH_PRIMARY}>
          <Link href="/employee/requests/new">{t("empty.action")}</Link>
        </Button>
      </section>
    );
  }

  return (
    <section className="bg-card border-border overflow-hidden rounded-2xl border">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <caption className="sr-only">{t("caption")}</caption>
          <thead className="bg-muted text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            <tr>
              <th scope="col" className="px-6 py-3 text-start">
                {t("columns.id")}
              </th>
              <th scope="col" className="px-6 py-3 text-start">
                {t("columns.title")}
              </th>
              <th scope="col" className="px-6 py-3 text-start">
                {t("columns.provider")}
              </th>
              <th scope="col" className="px-6 py-3 text-start">
                {t("columns.submitted")}
              </th>
              <th scope="col" className="px-6 py-3 text-start">
                {t("columns.status")}
              </th>
              <th scope="col" className="px-6 py-3">
                <span className="sr-only">{t("columns.actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {requests.map((r) => (
              <tr key={r.id} className="hover:bg-muted transition-colors">
                <td className="px-6 py-4 font-semibold whitespace-nowrap">
                  <bdi dir="ltr">{r.id}</bdi>
                  {unread.includes(r.id) && (
                    <span className="ms-2 inline-block size-2.5 rounded-full bg-blue-600 align-middle">
                      <span className="sr-only">{t("unread")}</span>
                    </span>
                  )}
                </td>
                <td className="px-6 py-4 font-semibold">
                  {r.requestTitle ? <bdi>{r.requestTitle}</bdi> : "—"}
                </td>
                <td className="px-6 py-4">
                  <bdi>{r.providerName}</bdi>
                </td>
                <td className="text-muted-foreground px-6 py-4 whitespace-nowrap">
                  {r.submittedAt
                    ? formatDate(locale, new Date(r.submittedAt), {
                        dateStyle: "medium",
                      })
                    : t("notSubmitted")}
                </td>
                <td className="px-6 py-4">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-6 py-4 text-end whitespace-nowrap">
                  {r.status !== "draft" && r.status !== "uploading" ? (
                    <Link
                      href={`/${officer ? "officer" : "employee"}/requests/${r.id}`}
                      aria-label={t("viewDetailsNamed", { id: r.id })}
                      className="text-compliant-foreground focus-visible:ring-ring/40 inline-flex items-center gap-1.5 rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
                    >
                      <Eye className="size-4 shrink-0" aria-hidden />
                      {t("viewDetails")}
                    </Link>
                  ) : (
                    <Link
                      href={{
                        pathname: "/employee/requests/new",
                        query: { draft: r.id },
                      }}
                      aria-label={t(
                        r.status === "draft"
                          ? "continueNamed"
                          : "continueUploadNamed",
                        { id: r.id },
                      )}
                      className="text-compliant-foreground focus-visible:ring-ring/40 rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
                    >
                      {t("continue")}
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
