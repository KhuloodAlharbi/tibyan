import { setRequestLocale } from "next-intl/server";

import { Navbar } from "@/components/landing/navbar";
import CTA from "@/components/sections/cta/default";
import FAQ from "@/components/sections/faq/default";
import Footer from "@/components/sections/footer/default";
import Hero from "@/components/sections/hero/default";
import Items from "@/components/sections/items/default";
import Logos from "@/components/sections/logos/default";
import Roles from "@/components/sections/roles/default";
import Stats from "@/components/sections/stats/default";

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
      <Logos />
      <Roles />
      <Items />
      <Stats />
      <FAQ />
      <CTA />
      <Footer />
    </main>
  );
}
