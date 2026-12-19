import { listRequests } from "@backend/requests/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { DataPattern, Officer } from "@/components/brand/elements";
import { RequestReviews } from "@/components/requests/request-reviews";
import Glow from "@/components/ui/glow";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "officer.requests" });
  return { title: t("title") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("officer.requests");
  // Read on every visit, not once at build time.
  await connection();
  const requests = await listRequests();
  return (
    <>
      <header className="section-navy relative overflow-hidden">
        <DataPattern
          tone="navy"
          background
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        <Glow variant="bottom" className="pointer-events-none" />
        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-6 px-4 pt-10 pb-24 sm:px-8">
          <div className="flex flex-col gap-2">
            <h1 className="tb-headline text-3xl font-semibold sm:text-4xl">
              {t("title")}
            </h1>
            <p className="text-muted-foreground max-w-md">{t("description")}</p>
          </div>
          <Officer
            tone="navy"
            label={null}
            className="hidden h-auto w-56 shrink-0 sm:block"
          />
        </div>
      </header>
      <div className="relative mx-auto -mt-16 flex max-w-6xl flex-col gap-6 px-4 pb-10 sm:px-8">
        {/* Drafts and unfinished uploads stay with the employee. */}
        <RequestReviews
          requests={requests.filter(
            (r) => r.status !== "draft" && r.status !== "uploading",
          )}
        />
      </div>
    </>
  );
}
