import { countWaiting } from "@backend/requests/store";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PortalShell } from "@/components/portal/portal-shell";
import { formatNumber } from "@/lib/format";

// The compliance officer portal. Open to anyone who picks "Compliance
// officer" on the Get started page: there are no accounts.
export default async function OfficerLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PortalShell
      role="officer"
      waiting={
        <Suspense fallback={null}>
          <Waiting locale={locale} />
        </Suspense>
      }
    >
      {children}
    </PortalShell>
  );
}

/** The number beside "Requests" in the sidebar. */
async function Waiting({ locale }: { locale: string }) {
  await connection();
  const t = await getTranslations({ locale, namespace: "portal" });
  // The portal still works if the number can't be read.
  const count = await countWaiting().catch(() => 0);
  if (count === 0) return null;
  const number = formatNumber(locale, count);
  return (
    <>
      <span aria-hidden>{number}</span>
      <span className="sr-only">{t("waiting", { count: number })}</span>
    </>
  );
}
