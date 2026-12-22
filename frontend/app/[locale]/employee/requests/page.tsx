import { listRequests } from "@backend/requests/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { Submit } from "@/components/brand/elements";
import { NavyPage } from "@/components/portal/navy-page";
import { RequestsTableSkeleton } from "@/components/requests/loading-skeletons";
import { RequestsTable } from "@/components/requests/requests-table";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "requests.list" });
  return { title: t("metaTitle") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("requests.list");
  return (
    <NavyPage
      title={t("title")}
      description={t("description")}
      picture={<Submit tone="navy" label={null} className="h-auto w-56" />}
    >
      {/* The title shows at once; the table fills in when the data arrives. */}
      <Suspense fallback={<RequestsTableSkeleton />}>
        <Requests />
      </Suspense>
    </NavyPage>
  );
}

async function Requests() {
  // Read on every visit, not once at build time.
  await connection();
  return <RequestsTable requests={await listRequests()} />;
}
