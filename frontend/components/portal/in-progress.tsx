import type { ReactNode } from "react";

/** Stands in for a page that isn't built yet. */
export function InProgress({
  picture,
  title,
  body,
}: {
  picture: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="flex min-h-[calc(100svh-4rem)] flex-col items-center justify-center gap-5 px-4 py-12 text-center">
      {picture}
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {title}
      </h1>
      <p className="text-muted-foreground max-w-sm">{body}</p>
    </div>
  );
}
