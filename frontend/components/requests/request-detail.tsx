import type { SubmittedRequest } from "@backend/requests/types";
import { ArrowLeft } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { StatusBadge } from "@/components/brand/status-badge";
import { DocumentViewer } from "@/components/requests/document-viewer";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";

/** One submitted request, the same for the employee and the officer. */
export function RequestDetail({
  request,
  back,
  children,
}: {
  request: SubmittedRequest;
  back: { href: string; label: string };
  /** Shown after the request and its documents */
  children?: React.ReactNode;
}) {
  const locale = useLocale();
  const t = useTranslations("requests.detail");
  const f = useTranslations("requests.form.fields");
  const { decision } = request;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 pt-3 pb-8 sm:px-8">
      <Link
        href={back.href}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium outline-none focus-visible:ring-[3px]"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
        {back.label}
      </Link>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <bdi dir="ltr" className="text-muted-foreground font-semibold">
            {request.id}
          </bdi>
          <StatusBadge status={request.status} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          <bdi>{request.requestTitle}</bdi>
        </h1>
      </header>

      {decision && (
        <section className="bg-card border-border rounded-2xl border p-6 sm:p-8">
          <h2 className="text-lg font-semibold">{t("decision")}</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {formatDate(locale, new Date(decision.decidedAt), {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </p>
          {decision.note && (
            <p dir="auto" className="mt-4 text-sm whitespace-pre-line">
              {decision.note}
            </p>
          )}
        </section>
      )}

      <section className="bg-card border-border rounded-2xl border p-6 sm:p-8">
        <h2 className="text-lg font-semibold">{t("summary")}</h2>
        <dl className="divide-border mt-4 divide-y text-sm">
          <Row label={f("providerName")}>
            <bdi>{request.providerName}</bdi>
          </Row>
          <Row label={t("submittedOn")}>
            {request.submittedAt
              ? formatDate(locale, new Date(request.submittedAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })
              : "—"}
          </Row>
          <Row label={f("requestDescription")}>
            <bdi className="whitespace-pre-line">
              {request.requestDescription}
            </bdi>
          </Row>
        </dl>
      </section>

      <section className="bg-card border-border flex flex-col gap-4 rounded-2xl border p-6 sm:p-8">
        <h2 className="text-lg font-semibold">{t("documents")}</h2>
        <DocumentViewer requestId={request.id} documents={request.documents} />
      </section>
      {children}
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-muted-foreground font-medium">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
