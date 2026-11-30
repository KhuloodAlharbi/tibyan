import {
  ChartPie,
  FileSearch,
  Gavel,
  ListChecks,
  MapPin,
  Quote,
} from "lucide-react";
import { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { Item, ItemDescription, ItemIcon, ItemTitle } from "../../ui/item";
import { Section } from "../../ui/section";

interface ItemProps {
  title: string;
  description: string;
  icon: ReactNode;
}

interface ItemsProps {
  id?: string;
  title?: string;
  items?: ItemProps[] | false;
  className?: string;
}

// Icons are the one place teal appears in this section (accent, not text).
const iconClass = "text-brand size-5 stroke-[1.5]";

const DEFAULT_ITEMS: ItemProps[] = [
  {
    title: "AI pre-assessment",
    description:
      "Outsourcing and new-product requests are checked against the regulations before they reach compliance.",
    icon: <FileSearch className={iconClass} />,
  },
  {
    title: "Every finding cited",
    description:
      "Each gap the AI raises links to the regulation and clause it comes from. No citation, no finding.",
    icon: <Quote className={iconClass} />,
  },
  {
    title: "Fix flags before submitting",
    description:
      "Employees see what the AI flagged, correct the request and track its status step by step.",
    icon: <ListChecks className={iconClass} />,
  },
  {
    title: "Hosting and sub-contractors",
    description:
      "Requests capture where the provider hosts data and who it sub-contracts to, so the review covers them.",
    icon: <MapPin className={iconClass} />,
  },
  {
    title: "The officer decides",
    description:
      "AI findings are advisory. The compliance officer reviews them and records one decision per request.",
    icon: <Gavel className={iconClass} />,
  },
  {
    title: "Officer analytics",
    description:
      "Requests received versus decided over time, and the gap types that come up most often.",
    icon: <ChartPie className={iconClass} />,
  },
];

export default function Items({
  id = "features",
  title = "Built for how bank requests are actually reviewed",
  items = DEFAULT_ITEMS,
  className,
}: ItemsProps) {
  return (
    <Section id={id} className={cn(className)}>
      <div className="max-w-container mx-auto flex flex-col items-center gap-6 sm:gap-20">
        <h2 className="max-w-[640px] text-center text-3xl leading-tight font-semibold sm:text-5xl sm:leading-tight">
          {title}
        </h2>
        {items !== false && items.length > 0 && (
          <div className="grid auto-rows-fr grid-cols-1 gap-0 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {items.map((item) => (
              <Item key={item.title}>
                <ItemTitle className="flex items-center gap-2">
                  <ItemIcon>{item.icon}</ItemIcon>
                  {item.title}
                </ItemTitle>
                <ItemDescription className="max-w-[320px]">
                  {item.description}
                </ItemDescription>
              </Item>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}
