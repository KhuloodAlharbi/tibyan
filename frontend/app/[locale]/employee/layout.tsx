import { requireRole } from "@backend/auth/session";
import { setRequestLocale } from "next-intl/server";

import { PortalShell } from "@/components/portal/portal-shell";

// Everything under /employee is for signed-in employees only.
// Signed out → /signin, compliance officers → /officer.
export default async function EmployeeLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireRole("employee");
  return (
    <PortalShell user={{ fullName: user.fullName, role: user.role }}>
      {children}
    </PortalShell>
  );
}
