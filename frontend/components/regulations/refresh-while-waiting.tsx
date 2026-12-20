"use client";

import { useEffect } from "react";

import { useRouter } from "@/i18n/navigation";

/** Reloads the page's data every minute, so a waiting file turns to ready. */
export function RefreshWhileWaiting() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 60_000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
