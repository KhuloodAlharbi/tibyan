import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { RequestForm } from "@/components/requests/request-form";
import { requireRole } from "@/lib/auth/session";
import { EMPTY_REQUEST } from "@/lib/requests/schema";
import { getResumable } from "@/lib/requests/store";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ draft?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "requests.form" });
  return { title: t("metaTitle") };
}

export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireRole("employee");
  const { draft } = await searchParams;
  // ?draft=REQ-011 continues a saved draft or an unfinished submission
  // (only the owner's own). Files stay in the browser, so they're attached again.
  const saved =
    typeof draft === "string" ? await getResumable(draft, user.id) : null;
  return (
    <RequestForm
      // A fresh key on every server render, so opening "New request" again
      // starts an empty form. Saving a draft doesn't re-render the page.
      key={saved?.id ?? crypto.randomUUID()}
      draftId={saved?.id}
      initialStatus={saved?.status}
      initialValues={
        saved
          ? { ...saved.values, documents: EMPTY_REQUEST.documents }
          : undefined
      }
    />
  );
}
