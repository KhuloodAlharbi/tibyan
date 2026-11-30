"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Approved } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { authConfig } from "@/config/auth";
import { siteConfig } from "@/config/site";
import { Link, useRouter } from "@/i18n/navigation";
import { signIn, signInWithMicrosoft } from "@/lib/auth";

import {
  AUTH_LINK,
  AuthHeading,
  Notice,
  OrDivider,
  PasswordInput,
  SubmitButton,
} from "./auth-ui";

type Status =
  | { kind: "idle" }
  | { kind: "error" }
  | { kind: "pending" }
  | { kind: "sso-unavailable" }
  | { kind: "welcome"; firstName: string };

/** Welcome hand-off stays under 1s before the role redirect. */
const WELCOME_MS = 800;

/** Emails are always left-to-right, right-aligned on Arabic pages. */
export const EMAIL_INPUT_PROPS = {
  type: "email",
  autoComplete: "email",
  inputMode: "email",
  dir: "ltr",
  className: "rtl:text-end",
} as const;

export function SignInForm() {
  const t = useTranslations("auth.signin");
  const v = useTranslations("auth.validation");
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [ssoLoading, setSsoLoading] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);

  const schema = useMemo(
    () =>
      z.object({
        email: z
          .string()
          .trim()
          .min(1, v("emailRequired"))
          .pipe(z.email(v("emailInvalid"))),
        password: z.string().min(1, v("passwordRequired")),
        keepSignedIn: z.boolean(),
      }),
    [v],
  );
  type Values = z.infer<typeof schema>;

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "", keepSignedIn: false },
  });
  const submitting = form.formState.isSubmitting;

  // Move focus to a new notice so keyboard and screen reader users get it.
  useEffect(() => {
    if (status.kind !== "idle" && status.kind !== "welcome") {
      noticeRef.current?.focus();
    }
  }, [status]);

  async function onSubmit(values: Values) {
    setStatus({ kind: "idle" });
    const result = await signIn(
      values.email,
      values.password,
      values.keepSignedIn,
    );
    if (result.ok) {
      router.prefetch(result.redirectTo);
      setStatus({ kind: "welcome", firstName: result.user.firstName });
      setTimeout(() => router.replace(result.redirectTo), WELCOME_MS);
      return;
    }
    if (result.reason === "pending-approval") {
      setStatus({ kind: "pending" });
    } else {
      setStatus({ kind: "error" });
      form.setValue("password", "");
    }
  }

  async function onMicrosoft() {
    setSsoLoading(true);
    // TODO(auth): Microsoft Entra ID SSO. Mock always reports "not configured".
    await signInWithMicrosoft();
    setSsoLoading(false);
    setStatus({ kind: "sso-unavailable" });
  }

  if (status.kind === "welcome") {
    return (
      <div
        role="status"
        className="animate-appear flex flex-col items-center gap-4 py-12 text-center"
      >
        <Approved className="size-14" label={null} />
        <p className="text-3xl font-semibold tracking-tight">
          {t("welcome", { name: status.firstName })}
        </p>
        <p className="text-muted-foreground">{t("redirecting")}</p>
      </div>
    );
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
          {status.kind === "error" && (
            <Notice ref={noticeRef} tone="error">
              {t("invalid")}
            </Notice>
          )}
          {status.kind === "pending" && (
            <Notice ref={noticeRef} tone="pending" title={t("pendingTitle")}>
              {t("pendingBody")}
            </Notice>
          )}
          {status.kind === "sso-unavailable" && (
            <Notice ref={noticeRef} tone="info">
              {t("ssoUnavailable")}
            </Notice>
          )}

          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("email")}</FormLabel>
                <FormControl>
                  <Input
                    {...EMAIL_INPUT_PROPS}
                    placeholder={t("emailPlaceholder", {
                      domain: authConfig.allowedEmailDomains[0],
                    })}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between">
                  <FormLabel>{t("password")}</FormLabel>
                  <Link
                    href="/forgot-password"
                    className={`${AUTH_LINK} text-sm font-medium`}
                  >
                    {t("forgot")}
                  </Link>
                </div>
                <FormControl>
                  <PasswordInput autoComplete="current-password" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="keepSignedIn"
            render={({ field }) => (
              <FormItem className="flex items-center gap-2">
                <FormControl>
                  <Checkbox
                    ref={field.ref}
                    checked={field.value}
                    onCheckedChange={(c) => field.onChange(c === true)}
                  />
                </FormControl>
                <FormLabel className="font-normal">
                  {t("keepSignedIn")}
                </FormLabel>
              </FormItem>
            )}
          />

          <SubmitButton loading={submitting} loadingText={t("submitting")}>
            {t("submit")}
          </SubmitButton>

          <OrDivider />

          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={onMicrosoft}
            disabled={ssoLoading || submitting}
            aria-busy={ssoLoading}
          >
            {t("microsoft")}
          </Button>
        </form>
      </Form>

      <p className="text-muted-foreground mt-8 text-center text-sm">
        {t("newTo")}{" "}
        <Link href={siteConfig.registerUrl} className={AUTH_LINK}>
          {t("requestAccess")}
        </Link>
      </p>
    </>
  );
}
