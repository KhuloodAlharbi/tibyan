"use client";

import { signOut } from "@backend/auth";
import { Loader2, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useFormStatus } from "react-dom";

import { cn } from "@/lib/utils";

function Inner({ className }: { className?: string }) {
  const t = useTranslations("portal");
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-busy={pending}
      className={cn(
        "focus-visible:ring-ring/40 inline-flex items-center gap-2 rounded-md text-sm font-medium outline-none focus-visible:ring-[3px]",
        className,
      )}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
      )}
      {t("signOut")}
    </button>
  );
}

/** Ends the session on the server, then goes to /signin. */
export function SignOutButton({ className }: { className?: string }) {
  return (
    <form action={signOut}>
      <Inner className={className} />
    </form>
  );
}
