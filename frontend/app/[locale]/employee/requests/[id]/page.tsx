import { getSubmitted } from "@backend/requests/store";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import {
  type RequestStatus,
  StatusBadge,
} from "@/components/brand/status-badge";
import { DocumentViewer } from "@/components/requests/document-viewer";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";

type Props = { params: Promise<{ locale: string; id: string }> };

// request_status (from the record) -> the app's status badge.
const BADGE: Record<string, RequestStatus> = {
  "Pending Review": "submitted",
  "Needs Adjustment": "needs-review",
  Approved: "compliant",
  Rejected: "non-compliant",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "requests.detail" });
  return { title: t("metaTitle", { id }) };
}

export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  // Only submitted requests have a detail page; drafts open the form.
  const request = /^REQ-\d+$/.test(id) ? await getSubmitted(id) : null;
  if (!request) notFound();

  const t = await getTranslations("requests.detail");
  const f = await getTranslations("requests.form.fields");

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-8">
      <Link
        href="/employee/requests"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium outline-none focus-visible:ring-[3px]"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
        {t("back")}
      </Link>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <bdi dir="ltr" className="text-muted-foreground font-semibold">
            {request.id}
          </bdi>
          <StatusBadge status={BADGE[request.requestStatus] ?? "submitted"} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          <bdi>{request.requestTitle}</bdi>
        </h1>
      </header>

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
