import { setRequestLocale } from "next-intl/server";

import { PortalShell } from "@/components/portal/portal-shell";

// The bank employee portal. Open to anyone who picks "Bank employee"
// on the Get started page: there are no accounts.
export default async function EmployeeLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PortalShell role="employee">{children}</PortalShell>;
}
