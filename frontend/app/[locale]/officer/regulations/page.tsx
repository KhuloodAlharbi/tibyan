import { storageError } from "@backend/azure/storage";
import { listRegulationFiles } from "@backend/regulations/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Submit } from "@/components/brand/elements";
import { NavyPage } from "@/components/portal/navy-page";
import { RefreshWhileWaiting } from "@/components/regulations/refresh-while-waiting";
import { RegulationLibrary } from "@/components/regulations/regulation-library";
import { RegulationUpload } from "@/components/regulations/regulation-upload";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "officer.regulations" });
  return { title: t("title") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("officer.regulations");
  // Read on every visit, not once at build time.
  await connection();
  const files = await listRegulationFiles().catch((error) => {
    console.error("[regulations] can't list files:", storageError(error));
    return null;
  });

  return (
    <NavyPage
      title={t("title")}
      description={t("body")}
      picture={<Submit tone="navy" label={null} className="h-auto w-48" />}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <RegulationUpload />
        {files ? (
          <RegulationLibrary files={files} />
        ) : (
          <p
            role="alert"
            className="bg-card shadow-raised text-muted-foreground rounded-2xl p-6 text-sm"
          >
            {t("cantList")}
          </p>
        )}
      </div>
      {files?.some((file) => file.regulations === 0) && <RefreshWhileWaiting />}
    </NavyPage>
  );
}
