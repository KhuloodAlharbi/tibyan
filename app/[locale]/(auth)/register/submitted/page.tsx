import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { SubmittedStatus } from "@/components/auth/submitted-status";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth.submitted" });
  return { title: t("metaTitle") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <SubmittedStatus />;
}
