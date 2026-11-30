"use client";

import { siteConfig } from "@/config/site";

import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  navigationMenuTriggerStyle,
} from "./navigation-menu";

interface NavigationLink {
  text: string;
  href: string;
}

interface NavigationProps {
  links?: NavigationLink[];
}

export default function Navigation({
  links = siteConfig.nav,
}: NavigationProps) {
  return (
    <NavigationMenu className="hidden md:flex">
      <NavigationMenuList>
        {links.map((link) => (
          <NavigationMenuItem key={link.href}>
            <NavigationMenuLink
              className={navigationMenuTriggerStyle()}
              asChild
            >
              <a href={link.href}>{link.text}</a>
            </NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
}
