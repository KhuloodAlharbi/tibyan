import { getSubmitted } from "@backend/requests/store";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ComplianceAssessment } from "@/components/requests/compliance-assessment";
import { RequestDetail } from "@/components/requests/request-detail";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "requests.detail" });
  return { title: t("metaTitle", { id }) };
}

export default async function Page({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const request = /^REQ-\d+$/.test(id) ? await getSubmitted(id) : null;
  if (!request) notFound();

  const t = await getTranslations("officer.requests");
  const open =
    request.status === "submitted" || request.status === "needs-review";
  return (
    <RequestDetail
      request={request}
      back={{ href: "/officer/requests", label: t("title") }}
    >
      <ComplianceAssessment requestId={request.id} open={open} />
    </RequestDetail>
  );
}
