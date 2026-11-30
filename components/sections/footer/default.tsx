import { ReactNode } from "react";

import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

import {
  Footer,
  FooterBottom,
  FooterColumn,
  FooterContent,
} from "../../ui/footer";

interface FooterLink {
  text: string;
  href: string;
}

interface FooterColumnProps {
  title: string;
  links: FooterLink[];
}

interface FooterProps {
  logo?: ReactNode;
  name?: string;
  tagline?: string;
  columns?: FooterColumnProps[];
  copyright?: string;
  policies?: FooterLink[];
  className?: string;
}

export default function FooterSection({
  logo,
  name = siteConfig.name,
  tagline = "AI regulatory assessment for bank requests.",
  columns = [
    {
      title: "Product",
      links: [
        { text: "How it works", href: "#how-it-works" },
        { text: "Features", href: "#features" },
        { text: "Sign in", href: siteConfig.signInUrl },
      ],
    },
    {
      title: "Company",
      links: [
        { text: "About", href: "#about" },
        { text: "Contact", href: "#contact" },
      ],
    },
  ],
  copyright = `© ${new Date().getFullYear()} ${siteConfig.name}. All rights reserved`,
  // TODO: add Privacy Policy / Terms once the pages exist
  policies = [],
  className,
}: FooterProps) {
  return (
    <footer className={cn("bg-background w-full px-4", className)}>
      <div className="max-w-container mx-auto">
        <Footer>
          <FooterContent>
            <FooterColumn className="col-span-2 sm:col-span-3 md:col-span-1">
              <div className="flex items-center gap-2">
                {logo}
                <h3 className="text-xl font-bold tracking-wide">{name}</h3>
              </div>
              <p className="text-muted-foreground max-w-[240px] text-sm">
                {tagline}
              </p>
            </FooterColumn>
            {columns.map((column) => (
              <FooterColumn key={column.title}>
                <h3 className="text-md pt-1 font-semibold">{column.title}</h3>
                {column.links.map((link) => (
                  <a
                    key={`${link.href}-${link.text}`}
                    href={link.href}
                    className="text-muted-foreground hover:text-foreground text-sm"
                  >
                    {link.text}
                  </a>
                ))}
              </FooterColumn>
            ))}
          </FooterContent>
          <FooterBottom>
            <div>{copyright}</div>
            {policies.length > 0 && (
              <div className="flex items-center gap-4">
                {policies.map((policy) => (
                  <a key={`${policy.href}-${policy.text}`} href={policy.href}>
                    {policy.text}
                  </a>
                ))}
              </div>
            )}
          </FooterBottom>
        </Footer>
      </div>
    </footer>
  );
}
