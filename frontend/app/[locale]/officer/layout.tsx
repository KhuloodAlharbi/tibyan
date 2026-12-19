import { setRequestLocale } from "next-intl/server";

import { PortalShell } from "@/components/portal/portal-shell";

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
  return <PortalShell role="officer">{children}</PortalShell>;
}
