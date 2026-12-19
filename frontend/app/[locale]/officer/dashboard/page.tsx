import {
  averageDecisionHours,
  citedRegulations,
  dailyCounts,
  latestDecisions,
} from "@backend/requests/dashboard";
import { listRequests, toStage } from "@backend/requests/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ReviewRunning } from "@/components/brand/elements";
import { StatusBadge } from "@/components/brand/status-badge";
import { Bars, ChartCard, DayColumns } from "@/components/dashboard/charts";
import { NavyPage } from "@/components/portal/navy-page";
import { StageCount, STAGES } from "@/components/requests/stages";
import { Link } from "@/i18n/navigation";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ days?: string | string[] }>;
};

const PERIODS = [7, 14, 30];
const LIST_LENGTH = 5;
const DAY = 24 * 60 * 60_000;
// How long requests have waited, in whole days. The last one has no end.
const WAITS = [
  { key: "upTo2", from: 0, to: 2 },
  { key: "upTo5", from: 3, to: 5 },
  { key: "upTo10", from: 6, to: 10 },
  { key: "over10", from: 11, to: Infinity },
] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "officer.dashboard" });
  return { title: t("title") };
}

export default async function Page({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("officer.dashboard");
  const status = await getTranslations("status");
  const asked = Number((await searchParams).days);
  const period = PERIODS.includes(asked) ? asked : 14;
  // Read on every visit, not once at build time.
  await connection();
  const [requests, daily, hours, cited, decisions] = await Promise.all([
    listRequests(),
    dailyCounts(period),
    averageDecisionHours(),
    citedRegulations(period, 6),
    latestDecisions(LIST_LENGTH),
  ]);

  const number = (value: number) => formatNumber(locale, value);
  const duration = (value: number, unit: "day" | "hour") =>
    formatNumber(locale, value, {
      style: "unit",
      unit,
      unitDisplay: "long",
      maximumFractionDigits: value < 10 ? 1 : 0,
    });
  const waited = (days: number) =>
    days === 0 ? t("today") : duration(days, "day");

  const count = (stage: string) =>
    requests.filter((r) => r.status === stage).length;
  const closed = count("compliant") + count("non-compliant");
  const now = new Date().getTime();
  const waiting = requests
    .flatMap((r) =>
      r.status === "submitted" && r.submittedAt
        ? [
            {
              id: r.id,
              title: r.requestTitle,
              since: new Date(r.submittedAt).getTime(),
            },
          ]
        : [],
    )
    .sort((a, b) => a.since - b.since)
    .map((r) => ({ ...r, days: Math.floor((now - r.since) / DAY) }));
  const questions = daily.reduce((sum, d) => sum + d.questions, 0);

  const figures = [
    {
      label: t("approvalRate"),
      value: closed
        ? formatNumber(locale, count("compliant") / closed, {
            style: "percent",
          })
        : null,
      note: t("approvalRateNote"),
    },
    {
      label: t("decisionTime"),
      value:
        hours === null
          ? null
          : hours < 48
            ? duration(hours, "hour")
            : duration(hours / 24, "day"),
      note: t("decisionTimeNote"),
    },
    {
      label: t("longestWait"),
      value: waiting.length ? waited(waiting[0].days) : null,
      note: waiting.length ? waiting[0].id : t("waitingEmpty"),
    },
  ];

  const day = (iso: string) =>
    formatDate(locale, new Date(`${iso}T12:00:00+03:00`), {
      day: "numeric",
      month: "short",
    });
  const waits = WAITS.map((w) => ({
    key: w.key,
    label: t(`waits.${w.key}`),
    value: waiting.filter((r) => r.days >= w.from && r.days <= w.to).length,
  }));
  const regulations = cited.map((r) => ({
    key: r.id,
    label: (locale === "en" && r.en) || r.ar || r.id,
    value: r.answers,
  }));
  const received = { label: t("received"), color: "bg-brand-navy" };
  const decided = { label: t("decided"), color: "bg-brand-teal" };
  const asks = { label: t("questions"), color: "bg-brand-navy" };
  const tableLabel = t("table");

  return (
    <NavyPage
      title={t("title")}
      description={t("description")}
      picture={
        <ReviewRunning tone="navy" label={null} className="h-auto w-48" />
      }
    >
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {STAGES.map((stage) => (
          <li key={stage.status}>
            <Link
              href={{
                pathname: "/officer/requests",
                query: { status: stage.status },
              }}
              className="bg-card focus-visible:ring-ring flex h-full items-center gap-3 rounded-2xl border p-4 shadow-sm transition-shadow outline-none hover:shadow-md focus-visible:ring-[3px]"
            >
              <StageCount
                Icon={stage.Icon}
                tone={stage.tone}
                count={count(stage.status)}
                label={status(stage.key)}
              />
            </Link>
          </li>
        ))}
      </ul>

      <dl className="bg-card divide-border grid divide-y rounded-2xl border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {figures.map((figure) => (
          <div key={figure.label} className="flex flex-col gap-1 p-6">
            <dt className="text-muted-foreground text-sm">{figure.label}</dt>
            <dd className="text-2xl font-semibold">{figure.value ?? "—"}</dd>
            <dd className="text-muted-foreground text-xs">{figure.note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <List
          title={t("waiting")}
          empty={t("waitingEmpty")}
          items={waiting.slice(0, LIST_LENGTH).map((r) => ({
            key: r.id,
            id: r.id,
            title: r.title,
            end: waited(r.days),
          }))}
        />
        <List
          title={t("decisions")}
          empty={t("decisionsEmpty")}
          items={decisions.map((d) => ({
            key: d.id,
            id: d.request_id,
            title: d.request_title,
            date: formatDate(locale, d.decided_at, {
              dateStyle: "medium",
              timeStyle: "short",
            }),
            end: <StatusBadge status={toStage(d.decision)} />,
          }))}
        />
      </div>

      <div className="section-navy mt-4 flex flex-wrap items-center justify-between gap-4 bg-transparent!">
        <h2 className="text-xl font-semibold">{t("activity")}</h2>
        <nav
          aria-label={t("period")}
          className="bg-card flex gap-1 rounded-xl border p-1 text-sm"
        >
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={{ pathname: "/officer/dashboard", query: { days: p } }}
              scroll={false}
              aria-current={p === period ? "true" : undefined}
              className={cn(
                "focus-visible:ring-ring/40 rounded-lg px-3 py-1.5 font-medium transition-colors outline-none focus-visible:ring-[3px]",
                p === period
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted",
              )}
            >
              {duration(p, "day")}
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title={t("flow")}
          note={t("flowNote")}
          tableLabel={tableLabel}
          head={[t("day"), received.label, decided.label]}
          rows={daily.map((d) => ({
            key: d.day,
            cells: [day(d.day), number(d.received), number(d.decided)],
          }))}
        >
          <DayColumns
            label={t("flow")}
            series={[received, decided]}
            days={daily.map((d) => ({
              key: d.day,
              label: day(d.day),
              values: [d.received, d.decided],
            }))}
            format={number}
          />
        </ChartCard>
        <ChartCard
          title={t("chat")}
          note={t("chatNote", { count: number(questions) })}
          tableLabel={tableLabel}
          head={[t("day"), asks.label]}
          rows={daily.map((d) => ({
            key: d.day,
            cells: [day(d.day), number(d.questions)],
          }))}
        >
          <DayColumns
            label={t("chat")}
            series={[asks]}
            days={daily.map((d) => ({
              key: d.day,
              label: day(d.day),
              values: [d.questions],
            }))}
            format={number}
          />
        </ChartCard>
        <ChartCard
          title={t("regulations")}
          note={t("regulationsNote")}
          tableLabel={tableLabel}
          head={[t("regulation"), t("answers")]}
          rows={regulations.map((r) => ({
            key: r.key,
            cells: [r.label, number(r.value)],
          }))}
        >
          {regulations.length > 0 ? (
            <Bars items={regulations} format={number} />
          ) : (
            <p className="text-muted-foreground text-sm">
              {t("regulationsEmpty")}
            </p>
          )}
        </ChartCard>
        <ChartCard
          title={t("wait")}
          note={t("waitNote")}
          tableLabel={tableLabel}
          head={[t("waitColumn"), t("requests")]}
          rows={waits.map((w) => ({
            key: w.key,
            cells: [w.label, number(w.value)],
          }))}
        >
          <Bars items={waits} format={number} />
        </ChartCard>
      </div>
    </NavyPage>
  );
}

function List({
  title,
  empty,
  items,
}: {
  title: string;
  empty: string;
  items: {
    key: string;
    id: string;
    title: string;
    date?: string;
    end: React.ReactNode;
  }[];
}) {
  return (
    <section className="bg-card min-w-0 overflow-hidden rounded-2xl border">
      <h2 className="px-6 pt-5 pb-3 text-lg font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="text-muted-foreground px-6 pb-6 text-sm">{empty}</p>
      ) : (
        <ul className="divide-border divide-y border-t">
          {items.map((item) => (
            <li key={item.key}>
              <Link
                href={`/officer/requests/${item.id}`}
                className="hover:bg-muted focus-visible:ring-ring/40 flex items-center justify-between gap-4 px-6 py-3.5 text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-inset"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <bdi className="truncate font-semibold">{item.title}</bdi>
                  <span className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
                    <bdi dir="ltr">{item.id}</bdi>
                    {item.date && <span>{item.date}</span>}
                  </span>
                </span>
                <span className="text-muted-foreground shrink-0">
                  {item.end}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
