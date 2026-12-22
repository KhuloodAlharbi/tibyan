import { setRequestLocale } from "next-intl/server";

import { CheckPattern, DataPattern } from "@/components/brand/elements";
import { Contact } from "@/components/landing/contact";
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
      {/* One background behind all these parts, so no edge shows between them */}
      <div className="section-navy relative overflow-hidden">
        <DataPattern
          tone="navy"
          background
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        <Hero />
        <Regulations />
        <Roles />
        <Features />
        <Stats />
      </div>
      <Faq />
      <div className="section-navy relative overflow-hidden">
        <CheckPattern
          tone="navy"
          background
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        <Contact />
        <Footer />
      </div>
    </main>
  );
}
