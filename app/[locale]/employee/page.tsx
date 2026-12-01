import { redirect } from "@/i18n/navigation";

type Props = { params: Promise<{ locale: string }> };

/** /employee has no page of its own: open the request form. */
export default async function Page({ params }: Props) {
  const { locale } = await params;
  redirect({ href: "/employee/requests/new", locale });
}
