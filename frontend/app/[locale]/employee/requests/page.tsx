import { listRequests } from "@backend/requests/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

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
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t("title")}
        </h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </header>
      {/* The title shows at once; the table fills in when the data arrives. */}
      <Suspense fallback={<RequestsTableSkeleton />}>
        <Requests />
      </Suspense>
    </div>
  );
}

async function Requests() {
  // Read on every visit, not once at build time.
  await connection();
  return <RequestsTable requests={await listRequests()} />;
}
