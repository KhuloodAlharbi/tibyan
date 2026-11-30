import { ReactNode } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../../ui/accordion";
import { Section } from "../../ui/section";

interface FAQItemProps {
  question: string;
  answer: ReactNode;
  value?: string;
}

interface FAQProps {
  id?: string;
  title?: string;
  items?: FAQItemProps[] | false;
  className?: string;
}

function Answer({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground mb-4 max-w-[640px] text-balance">
      {children}
    </p>
  );
}

const DEFAULT_ITEMS: FAQItemProps[] = [
  {
    question: "What is TIBYAN?",
    answer: (
      <Answer>
        TIBYAN is an AI regulatory assessment tool for banks. It reviews
        internal requests, such as outsourcing arrangements and new products,
        against the applicable regulations before they reach the compliance
        team.
      </Answer>
    ),
  },
  {
    question: "Does the AI approve or reject requests?",
    answer: (
      <Answer>
        No. The AI is advisory only. It raises findings; the compliance officer
        reviews them and records the decision.
      </Answer>
    ),
  },
  {
    question: "How do I know where a finding comes from?",
    answer: (
      <Answer>
        Every finding cites the regulation it is based on, with a link to the
        source. Gaps carry their source link too, so employees and officers can
        check the text themselves.
      </Answer>
    ),
  },
  {
    question: "Who uses TIBYAN?",
    answer: (
      <Answer>
        Two roles. Bank employees submit requests, track their status and fix
        what the AI flags. Compliance officers work through the review queue
        and decide. Your role comes from your account.
      </Answer>
    ),
  },
  {
    question: "What information does a request need?",
    answer: (
      <Answer>
        The request form asks for the service type, its criticality, where the
        provider hosts data and which sub-contractors it relies on, so the
        review covers all of them.
      </Answer>
    ),
  },
];

export default function FAQ({
  id = "about",
  title = "Questions and answers",
  items = DEFAULT_ITEMS,
  className,
}: FAQProps) {
  return (
    <Section id={id} className={className}>
      <div className="max-w-container mx-auto flex flex-col items-center gap-8">
        <h2 className="text-center text-3xl font-semibold sm:text-5xl">
          {title}
        </h2>
        {items !== false && items.length > 0 && (
          <Accordion type="single" collapsible className="w-full max-w-[800px]">
            {items.map((item, index) => (
              <AccordionItem
                key={item.value ?? item.question}
                value={item.value || `item-${index + 1}`}
              >
                <AccordionTrigger>{item.question}</AccordionTrigger>
                <AccordionContent>{item.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </div>
    </Section>
  );
}
