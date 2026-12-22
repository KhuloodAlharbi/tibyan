"use client";

import { sendMessageAction } from "@backend/contact/actions";
import {
  LIMITS,
  messageSchema,
  type Topic,
  TOPICS,
} from "@backend/contact/message";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const CHECKED = ["name", "email", "message"] as const;
type Errors = Partial<Record<(typeof CHECKED)[number], string>>;

/** A label, its box and its error. With `rows`, the box is a text area. */
function Field({
  name,
  required,
  error,
  rows,
  className,
  ...input
}: React.ComponentProps<"input"> & {
  name: keyof typeof LIMITS;
  error?: string;
  rows?: number;
}) {
  const t = useTranslations("contact.form");
  const id = useId();
  const box = {
    id,
    name,
    required,
    maxLength: LIMITS[name],
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${id}-error` : undefined,
    className: cn("bg-muted/40 h-12 rounded-lg px-4 text-base", className),
  };
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="gap-0">
        {t(name)}
        {required && (
          <span aria-hidden className="text-noncompliant-foreground">
            {" *"}
          </span>
        )}
      </Label>
      {rows ? <Textarea {...box} rows={rows} /> : <Input {...input} {...box} />}
      {error && (
        <p id={`${id}-error`} className="text-noncompliant-foreground text-sm">
          {error}
        </p>
      )}
    </div>
  );
}

/** Saves the message for the team (backend/contact). */
export function ContactForm() {
  const t = useTranslations("contact.form");
  const [topic, setTopic] = useState<Topic>("trial");
  const [state, setState] = useState<
    "idle" | "sending" | "sent" | "invalid" | "busy" | "storage"
  >("idle");
  const [errors, setErrors] = useState<Errors>({});
  const thanks = useRef<HTMLHeadingElement>(null);

  // The form is gone once sent, so move focus to what replaced it.
  useEffect(() => {
    if (state === "sent") thanks.current?.focus();
  }, [state]);

  const card =
    "section-light bg-card text-foreground flex flex-col gap-5 rounded-2xl p-5 shadow-2xl sm:p-7";

  if (state === "sent") {
    return (
      <div
        className={cn(
          card,
          "animate-in fade-in zoom-in-95 min-h-96 items-center justify-center text-center duration-500",
        )}
      >
        <span className="bg-brand text-brand-foreground flex size-16 items-center justify-center rounded-full">
          <Check aria-hidden className="size-8" strokeWidth={3} />
        </span>
        <h3
          ref={thanks}
          tabIndex={-1}
          className="text-2xl font-semibold outline-none"
        >
          {t("sent.title")}
        </h3>
        <p className="text-muted-foreground max-w-[34ch]">
          {t("sent.description")}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => setState("idle")}
        >
          {t("sent.again")}
        </Button>
      </div>
    );
  }

  const sending = state === "sending";
  const failed = state === "invalid" || state === "busy" || state === "storage";

  return (
    <form
      className={card}
      // Our own messages, in the page's language, not the browser's
      noValidate
      onChange={(event) => {
        const { name } = event.target as unknown as HTMLInputElement;
        if (name in errors) setErrors({ ...errors, [name]: undefined });
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (sending) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const parsed = messageSchema.safeParse(Object.fromEntries(data));
        const next: Errors = {};
        for (const { path } of parsed.error?.issues ?? []) {
          const name = CHECKED.find((key) => key === path[0]);
          if (!name || next[name]) continue;
          const empty = !String(data.get(name)).trim();
          next[name] = t(empty ? `errors.${name}Required` : "errors.email");
        }
        setErrors(next);
        if (!parsed.success) {
          const first = CHECKED.find((name) => next[name]);
          setState(first ? "idle" : "invalid");
          form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
          return;
        }

        setState("sending");
        try {
          const result = await sendMessageAction(parsed.data);
          setState(result.ok ? "sent" : result.reason);
        } catch {
          // No connection to the site.
          setState("storage");
        }
      }}
    >
      <fieldset>
        <legend className="mb-3 text-sm font-medium">{t("topic")}</legend>
        <div className="flex flex-wrap gap-2">
          {TOPICS.map((key) => (
            <label
              key={key}
              className={cn(
                "has-focus-visible:ring-ring/50 relative cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition-colors has-focus-visible:ring-[3px]",
                topic === key
                  ? "bg-brand-navy border-transparent text-white"
                  : "hover:border-brand-navy/40",
              )}
            >
              <input
                type="radio"
                name="topic"
                value={key}
                checked={topic === key}
                onChange={() => setTopic(key)}
                className="sr-only"
              />
              {t(`topics.${key}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="name" required autoComplete="name" error={errors.name} />
        <Field name="bank" autoComplete="organization" />
      </div>
      <Field
        name="email"
        type="email"
        dir="ltr"
        autoComplete="email"
        required
        error={errors.email}
        className="rtl:text-right"
      />
      <Field
        name="message"
        rows={4}
        required
        error={errors.message}
        className="h-auto min-h-28 py-3"
      />
      <input
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="hidden"
      />
      <div className="flex flex-col gap-3">
        <button
          type="submit"
          disabled={sending}
          className="group bg-brand-teal text-brand-navy focus-visible:ring-brand-navy/40 flex h-13 w-full items-center justify-between rounded-full ps-6 pe-1.5 text-base font-semibold transition-shadow duration-300 outline-none hover:shadow-[0_10px_28px_-10px_var(--tb-teal)] focus-visible:ring-[3px] disabled:opacity-70"
        >
          {sending ? t("sending") : t("send")}
          <span
            aria-hidden
            className="bg-brand-navy flex size-10 items-center justify-center overflow-hidden rounded-full text-white"
          >
            {sending ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <ArrowRight className="size-5 transition-transform duration-300 group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" />
            )}
          </span>
        </button>
        <p
          role="status"
          className={cn(
            "text-center text-sm",
            failed ? "text-noncompliant-foreground" : "text-muted-foreground",
          )}
        >
          {failed ? t(`errors.${state}`) : t("note")}
        </p>
      </div>
    </form>
  );
}
