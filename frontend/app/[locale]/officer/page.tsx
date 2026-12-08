import { ArrowLeftRight } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { LogoNavy, Officer } from "@/components/brand/elements";
import { siteConfig } from "@/config/site";
import { Link } from "@/i18n/navigation";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "officer" });
  return { title: t("metaTitle") };
}

// Placeholder until the compliance officer workspace is built.
export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("officer");
  const portal = await getTranslations("portal");
  return (
    <main className="bg-muted flex min-h-svh items-center justify-center px-4 py-12">
      <div className="bg-card border-border flex w-full max-w-lg flex-col items-center gap-6 rounded-2xl border p-8 text-center shadow-sm sm:p-10">
        <LogoNavy className="h-auto w-28" alt={portal("brand")} />
        <Officer className="h-auto w-40" label={null} />
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("title")}
          </h1>
          <p className="text-muted-foreground">{t("body")}</p>
        </div>
        <Link
          href={siteConfig.getStartedUrl}
          className="border-input hover:bg-muted focus-visible:ring-ring/40 inline-flex h-10 items-center gap-2 rounded-md border px-5 text-sm font-medium outline-none focus-visible:ring-[3px]"
        >
          <ArrowLeftRight className="size-4" aria-hidden />
          {portal("changeRole")}
        </Link>
      </div>
    </main>
  );
}
