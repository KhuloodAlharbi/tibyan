"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { siteConfig } from "@/config/site";
import { Link } from "@/i18n/navigation";
import { requestPasswordReset } from "@/lib/auth";

import {
  AUTH_LINK,
  AuthHeading,
  EmailText,
  Notice,
  SubmitButton,
} from "./auth-ui";
import { EMAIL_INPUT_PROPS } from "./signin-form";

export function ForgotPasswordForm() {
  const t = useTranslations("auth.forgot");
  const v = useTranslations("auth.validation");
  const common = useTranslations("common");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  const schema = useMemo(
    () =>
      z.object({
        email: z
          .string()
          .trim()
          .min(1, v("emailRequired"))
          .pipe(z.email(v("emailInvalid"))),
      }),
    [v],
  );
  type Values = z.infer<typeof schema>;

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });

  useEffect(() => {
    if (sentTo) noticeRef.current?.focus();
  }, [sentTo]);

  async function onSubmit(values: Values) {
    // Same message whether or not the email has an account.
    await requestPasswordReset(values.email);
    setSentTo(values.email);
  }

  return (
    <>
      <AuthHeading title={t("title")} description={t("description")} />

      <Form {...form}>
        <form
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-5"
        >
          {sentTo && (
            <Notice ref={noticeRef} tone="success" title={t("successTitle")}>
              {t.rich("successBody", {
                address: sentTo,
                email: (chunks) => <EmailText>{chunks}</EmailText>,
              })}
            </Notice>
          )}

          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("email")}</FormLabel>
                <FormControl>
                  <Input {...EMAIL_INPUT_PROPS} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <SubmitButton
            loading={form.formState.isSubmitting}
            loadingText={t("submitting")}
          >
            {t("submit")}
          </SubmitButton>
        </form>
      </Form>

      <p className="text-muted-foreground mt-8 text-center text-sm">
        <Link href={siteConfig.signInUrl} className={AUTH_LINK}>
          {common("backToSignIn")}
        </Link>
      </p>
    </>
  );
}
