import { DataPattern } from "@/components/brand/elements";
import { DisplayText } from "@/components/typography/arabic-display";
import Glow from "@/components/ui/glow";
import { cn } from "@/lib/utils";

/** A portal page on the navy pattern: title, picture, then its cards. */
export function NavyPage({
  title,
  description,
  picture,
  headingRef,
  className,
  children,
}: {
  title: string;
  description: string;
  /** Decorative; hidden on phones */
  picture?: React.ReactNode;
  /** To move focus to the title */
  headingRef?: React.Ref<HTMLHeadingElement>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-navy-top className="relative -mt-16 min-h-svh pt-16">
      <div
        aria-hidden
        className="section-navy pointer-events-none absolute inset-0 overflow-hidden"
      >
        <DataPattern
          tone="navy"
          background
          className="absolute inset-0 h-full w-full"
        />
        <Glow variant="center" />
      </div>
      <header className="section-navy relative bg-transparent!">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-4 pt-3 pb-6 sm:px-8">
          <div className="flex flex-col gap-2">
            <h1
              ref={headingRef}
              tabIndex={headingRef ? -1 : undefined}
              className="tb-headline text-3xl font-semibold outline-none sm:text-4xl"
            >
              <DisplayText text={title} />
            </h1>
            <p className="text-muted-foreground max-w-md">{description}</p>
          </div>
          {picture && (
            <div className="tb-live hidden shrink-0 sm:block">{picture}</div>
          )}
        </div>
      </header>
      <div
        className={cn(
          "relative mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-20 sm:px-8",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
