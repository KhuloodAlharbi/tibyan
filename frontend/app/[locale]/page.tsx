import { setRequestLocale } from "next-intl/server";

import { Cta } from "@/components/landing/cta";
import { Faq } from "@/components/landing/faq";
import { Features } from "@/components/landing/features";
import { Footer } from "@/components/landing/footer";
import { Hero } from "@/components/landing/hero";
import { Navbar } from "@/components/landing/navbar";
import { Regulations } from "@/components/landing/regulations";
import { Roles } from "@/components/landing/roles";
import { Stats } from "@/components/landing/stats";

export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <main className="bg-background text-foreground min-h-screen w-full">
      <Navbar />
      <Hero />
      <Regulations />
      <Roles />
      <Features />
      <Stats />
      <Faq />
      <Cta />
      <Footer />
    </main>
  );
}
