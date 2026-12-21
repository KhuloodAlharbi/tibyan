import { getSubmitted } from "@backend/requests/store";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { RequestDetail } from "@/components/requests/request-detail";
import { ResponseFiles } from "@/components/requests/response-files";

type Props = { params: Promise<{ locale: string; id: string }> };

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
  return (
    <RequestDetail
      request={request}
      back={{ href: "/employee/requests", label: t("back") }}
    >
      {request.decision && <ResponseFiles requestId={request.id} />}
    </RequestDetail>
  );
}
