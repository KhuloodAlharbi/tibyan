import { setRequestLocale } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";

export default async function AuthLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AuthShell>{children}</AuthShell>;
}
