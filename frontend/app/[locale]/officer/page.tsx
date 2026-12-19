import { redirect } from "@/i18n/navigation";

type Props = { params: Promise<{ locale: string }> };

/** /officer has no page of its own: open the requests. */
export default async function Page({ params }: Props) {
  const { locale } = await params;
  redirect({ href: "/officer/requests", locale });
}
