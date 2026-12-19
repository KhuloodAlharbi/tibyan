import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ReviewRunning } from "@/components/brand/elements";
import { InProgress } from "@/components/portal/in-progress";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "officer.dashboard" });
  return { title: t("title") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("officer.dashboard");
  return (
    <InProgress
      picture={<ReviewRunning className="h-auto w-56" label={null} />}
      title={t("title")}
      body={t("body")}
    />
  );
}
