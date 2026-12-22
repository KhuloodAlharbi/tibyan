import { listRequests } from "@backend/requests/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { DataPattern } from "@/components/brand/elements";
import { RequestsTableSkeleton } from "@/components/requests/loading-skeletons";
import { RequestsTable } from "@/components/requests/requests-table";
import Glow from "@/components/ui/glow";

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
    <>
      <header
        data-navy-top
        className="section-navy relative -mt-16 overflow-hidden pt-16"
      >
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <DataPattern
            tone="navy"
            background
            className="absolute inset-0 h-full w-full"
          />
          <Glow variant="center" />
        </div>
        <div className="relative mx-auto flex max-w-6xl flex-col gap-2 px-4 pt-3 pb-7 sm:px-8">
          <h1 className="tb-headline text-3xl font-semibold sm:text-4xl">
            {t("title")}
          </h1>
          <p className="text-muted-foreground">{t("description")}</p>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-6 pb-8 sm:px-8">
        {/* The title shows at once; the table fills in when the data arrives. */}
        <Suspense fallback={<RequestsTableSkeleton />}>
          <Requests />
        </Suspense>
      </div>
    </>
  );
}

async function Requests() {
  // Read on every visit, not once at build time.
  await connection();
  return <RequestsTable requests={await listRequests()} />;
}
