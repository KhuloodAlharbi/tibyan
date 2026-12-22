import { cn } from "@/lib/utils";

/** A card with a heading, a chart and the same numbers as a table. */
export function ChartCard({
  title,
  note,
  tableLabel,
  head,
  rows,
  className,
  children,
}: {
  title: string;
  note?: string;
  tableLabel: string;
  head: string[];
  rows: { key: string; cells: string[] }[];
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "bg-card flex min-w-0 flex-col gap-5 rounded-2xl border p-6",
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <p className="text-muted-foreground text-sm">{note}</p>}
      </div>
      {children}
      <details className="mt-auto text-sm">
        <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 w-fit cursor-pointer rounded-sm text-xs font-medium outline-none focus-visible:ring-[3px]">
          {tableLabel}
        </summary>
        <div className="mt-3 max-h-56 overflow-auto">
          <table className="w-full text-start tabular-nums">
            <thead className="text-muted-foreground text-xs">
              <tr>
                {head.map((h) => (
                  <th key={h} scope="col" className="py-1.5 pe-4 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y border-t">
              {rows.map((row) => (
                <tr key={row.key}>
                  {row.cells.map((cell, i) => (
                    <td key={i} className="py-1.5 pe-4">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export interface Series {
  label: string;
  /** Background class of the marks */
  color: string;
}

/** Columns per day, with the day's numbers on hover or focus. */
export function DayColumns({
  label,
  series,
  days,
  format,
}: {
  label: string;
  series: Series[];
  /** One value per series */
  days: { key: string; label: string; values: number[] }[];
  format: (value: number) => string;
}) {
  // An even top, so the middle line is a whole number.
  const highest = Math.max(...days.flatMap((d) => d.values));
  const top = Math.max(2, Math.ceil(highest / 2) * 2);
  const ticks = [top, top / 2, 0];
  return (
    <div className="flex flex-col gap-3">
      {series.length > 1 && (
        <ul className="text-muted-foreground flex flex-wrap gap-4 text-xs">
          {series.map((s) => (
            <li key={s.label} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn("size-2.5 rounded-xs", s.color)}
              />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-3">
        <div
          aria-hidden
          className="text-muted-foreground flex h-40 flex-col justify-between text-xs leading-none tabular-nums"
        >
          {ticks.map((tick) => (
            <span key={tick} className="-my-1.5 text-end">
              {format(tick)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-40">
            <div
              aria-hidden
              className="absolute inset-0 flex flex-col justify-between"
            >
              {ticks.map((tick) => (
                <span key={tick} className="border-border border-t" />
              ))}
            </div>
            <ul aria-label={label} className="relative flex h-full">
              {days.map((day, i) => (
                <li
                  key={day.key}
                  tabIndex={0}
                  className="group hover:bg-muted/70 focus-visible:bg-muted/70 relative flex min-w-0 flex-1 items-end justify-center gap-0.5 px-px outline-none"
                >
                  {day.values.map((value, n) => (
                    <span
                      key={n}
                      aria-hidden
                      className={cn(
                        "w-full max-w-5 origin-bottom rounded-t-[4px] motion-safe:animate-[tb-grow-y_600ms_cubic-bezier(0.2,0.7,0.2,1)_backwards]",
                        series[n].color,
                      )}
                      style={{
                        height: `${(value / top) * 100}%`,
                        animationDelay: `${i * 18}ms`,
                      }}
                    />
                  ))}
                  <span
                    className={cn(
                      "bg-primary text-primary-foreground pointer-events-none absolute bottom-full z-10 mb-1 flex flex-col gap-0.5 rounded-lg px-3 py-2 text-xs whitespace-nowrap opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100",
                      i < days.length / 3 && "start-0",
                      i >= (days.length * 2) / 3 && "end-0",
                    )}
                  >
                    <span className="font-semibold">{day.label}</span>
                    {day.values.map((value, n) => (
                      <span key={n}>
                        {series[n].label}: {format(value)}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div
            aria-hidden
            className="text-muted-foreground mt-2 flex justify-between text-xs"
          >
            <span>{days[0].label}</span>
            <span>{days[days.length - 1].label}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Horizontal bars: each one has its name and number in text. */
export function Bars({
  items,
  format,
}: {
  items: { key: string; label: string; value: number }[];
  format: (value: number) => string;
}) {
  const top = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="flex flex-col gap-3.5 text-sm">
      {items.map((item) => (
        <li key={item.key} className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-4">
            <bdi className="truncate" title={item.label}>
              {item.label}
            </bdi>
            <span className="font-semibold tabular-nums">
              {format(item.value)}
            </span>
          </span>
          <span aria-hidden className="bg-muted h-2 rounded-e-[4px]">
            <span
              className="bg-brand-navy block h-full origin-left rounded-e-[4px] motion-safe:animate-[tb-grow-x_600ms_cubic-bezier(0.2,0.7,0.2,1)_backwards] rtl:origin-right"
              style={{ width: `${(item.value / top) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Parts of a whole in one bar. Each part is also named and counted. */
export function SplitBar({
  items,
  format,
}: {
  items: {
    key: string;
    label: string;
    value: number;
    color: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[];
  format: (value: number) => string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div
        aria-hidden
        className="flex h-4 origin-left gap-0.5 overflow-hidden rounded-md motion-safe:animate-[tb-grow-x_600ms_cubic-bezier(0.2,0.7,0.2,1)_backwards] rtl:origin-right"
      >
        {items
          .filter((item) => item.value > 0)
          .map((item) => (
            <span
              key={item.key}
              className={cn("min-w-1", item.color)}
              style={{ flexGrow: item.value, flexBasis: 0 }}
            />
          ))}
      </div>
      <ul className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-2">
            <span
              aria-hidden
              className={cn("size-2.5 shrink-0 rounded-xs", item.color)}
            />
            <item.Icon className="text-muted-foreground size-4 shrink-0" />
            <span className="min-w-0 flex-1">{item.label}</span>
            <span className="font-semibold tabular-nums">
              {format(item.value)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
