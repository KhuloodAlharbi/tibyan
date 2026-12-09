import { type VariantProps } from "class-variance-authority";
import { type ComponentProps, type ReactNode } from "react";

import { Link } from "@/i18n/navigation";

import { Button, buttonVariants } from "./button";

export interface LinkButtonProps {
  href: string;
  children: ReactNode;
  variant?: VariantProps<typeof buttonVariants>["variant"];
  icon?: ReactNode;
  iconRight?: ReactNode;
  size?: ComponentProps<typeof Button>["size"];
}

/** Internal paths keep the current locale; #anchors and mailto: stay plain. */
export function LinkButton({
  href,
  children,
  variant = "default",
  icon,
  iconRight,
  size = "lg",
}: LinkButtonProps) {
  const content = (
    <>
      {icon}
      {children}
      {iconRight}
    </>
  );
  return (
    <Button variant={variant} size={size} asChild>
      {href.startsWith("/") ? (
        <Link href={href}>{content}</Link>
      ) : (
        <a href={href}>{content}</a>
      )}
    </Button>
  );
}
