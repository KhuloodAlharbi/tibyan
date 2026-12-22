import { unreadRequests } from "@backend/compliance-agent/chat";
import { listRequests } from "@backend/requests/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Officer } from "@/components/brand/elements";
import { NavyPage } from "@/components/portal/navy-page";
import { RequestReviews } from "@/components/requests/request-reviews";
import { STAGES } from "@/components/requests/stages";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "officer.requests" });
  return { title: t("title") };
}

export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("officer.requests");
  const { status } = await searchParams;
  // Read on every visit, not once at build time.
  await connection();
  const requests = await listRequests();
  // The list still shows if the marks can't be read.
  const unread = await unreadRequests().catch(() => []);
  return (
    <NavyPage
      title={t("title")}
      description={t("description")}
      picture={<Officer tone="navy" label={null} className="h-auto w-56" />}
    >
      {/* Drafts and unfinished uploads stay with the employee. */}
      <RequestReviews
        unread={unread}
        // The dashboard links here with one status chosen.
        initialFilter={STAGES.find((s) => s.status === status)?.status}
        requests={requests.filter(
          (r) => r.status !== "draft" && r.status !== "uploading",
        )}
      />
    </NavyPage>
  );
}
