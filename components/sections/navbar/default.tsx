"use client";

import { Menu } from "lucide-react";
import { ReactNode } from "react";

import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

import { Button } from "../../ui/button";
import {
  Navbar as NavbarComponent,
  NavbarLeft,
  NavbarRight,
} from "../../ui/navbar";
import Navigation from "../../ui/navigation";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "../../ui/sheet";

interface NavbarLink {
  text: string;
  href: string;
}

interface NavbarProps {
  logo?: ReactNode;
  name?: string;
  homeUrl?: string;
  links?: NavbarLink[];
  signInUrl?: string;
  className?: string;
}

/**
 * Landing navbar. Sits on navy (section-navy) so it reads as one band
 * with the Hero; the only action is "Sign in" (teal on navy).
 */
export default function Navbar({
  logo,
  name = siteConfig.name,
  homeUrl = "/",
  links = siteConfig.nav,
  signInUrl = siteConfig.signInUrl,
  className,
}: NavbarProps) {
  return (
    <header
      className={cn(
        "section-navy sticky top-0 z-50 border-b px-4",
        className,
      )}
    >
      <div className="max-w-container relative mx-auto">
        <NavbarComponent>
          <NavbarLeft>
            <a
              href={homeUrl}
              className="flex items-center gap-2 text-xl font-bold tracking-wide"
            >
              {logo}
              {name}
            </a>
            <Navigation links={links} />
          </NavbarLeft>
          <NavbarRight>
            <Button variant="default" asChild>
              <a href={signInUrl}>Sign in</a>
            </Button>
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 md:hidden"
                >
                  <Menu className="size-5" />
                  <span className="sr-only">Toggle navigation menu</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right">
                <SheetTitle className="sr-only">Navigation menu</SheetTitle>
                <nav className="grid gap-6 p-6 text-lg font-medium">
                  <a href={homeUrl} className="text-xl font-bold">
                    {name}
                  </a>
                  {links.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      {link.text}
                    </a>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
          </NavbarRight>
        </NavbarComponent>
      </div>
    </header>
  );
}
