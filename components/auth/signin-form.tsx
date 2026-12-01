"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Approved, Decision, Request } from "@/components/brand/elements";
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
import {
  RadioGroup,
  RadioGroupIndicator,
  RadioGroupItem,
} from "@/components/ui/radio-group";
import { authConfig, roles } from "@/config/auth";
import { siteConfig } from "@/config/site";
import { Link, useRouter } from "@/i18n/navigation";
import { type Role, signIn, signInWithMicrosoft } from "@/lib/auth";
import { cn } from "@/lib/utils";

import {
  AUTH_LINK,
  AuthHeading,
  EMAIL_INPUT_PROPS,
  Notice,
  OrDivider,
  PasswordInput,
  SubmitButton,
} from "./auth-ui";

type Status =
  | { kind: "idle" }
  | { kind: "error" }
  | { kind: "pending" }
  | { kind: "role-mismatch"; role: Role }
  | { kind: "sso-unavailable" }
  | { kind: "welcome"; firstName: string };

/** How long "Welcome, {name}" shows before the redirect. */
const WELCOME_MS = 800;

const ROLE_ICONS = { employee: Request, officer: Decision } as const;

/** @param next Page to return to after signing in (from ?next=). */
export function SignInForm({ next }: { next?: string }) {
  const t = useTranslations("auth.signin");
  const v = useTranslations("auth.validation");
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [ssoLoading, setSsoLoading] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);

  const schema = useMemo(
    () =>
      z.object({
        role: z.enum(roles),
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
    defaultValues: {
      role: "employee",
      email: "",
      password: "",
      keepSignedIn: false,
    },
  });
  const submitting = form.formState.isSubmitting;

  // Focus new notices so screen reader and keyboard users notice them.
  useEffect(() => {
    if (status.kind !== "idle" && status.kind !== "welcome") {
      noticeRef.current?.focus();
    }
  }, [status]);

  async function onSubmit(values: Values) {
    setStatus({ kind: "idle" });
    const result = await signIn({ ...values, next });
    if (result.ok) {
      router.prefetch(result.redirectTo);
      setStatus({ kind: "welcome", firstName: result.firstName });
      setTimeout(() => router.replace(result.redirectTo), WELCOME_MS);
      return;
    }
    if (result.reason === "pending-approval") {
      setStatus({ kind: "pending" });
    } else if (result.reason === "role-mismatch") {
      // Keep what they typed: picking the other role is enough.
      setStatus({ kind: "role-mismatch", role: values.role });
    } else {
      setStatus({ kind: "error" });
      form.setValue("password", "");
    }
  }

  async function onMicrosoft() {
    setSsoLoading(true);
    // TODO(auth): Microsoft Entra ID sign-in (see docs/backend.md).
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
          {status.kind === "role-mismatch" && (
            <Notice ref={noticeRef} tone="error">
              {t(`roleMismatch.${status.role}`)}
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
            name="role"
            render={({ field }) => (
              <FormItem>
                <p
                  id="signin-role"
                  className="text-muted-foreground text-xs font-semibold tracking-wide uppercase"
                >
                  {t("roleLabel")}
                </p>
                <FormControl>
                  <RadioGroup
                    value={field.value}
                    onValueChange={(value) => {
                      field.onChange(value);
                      if (status.kind === "role-mismatch") {
                        setStatus({ kind: "idle" });
                      }
                    }}
                    aria-labelledby="signin-role"
                    className="grid-cols-1 gap-3 min-[420px]:grid-cols-2"
                  >
                    {roles.map((role, i) => {
                      const Icon = ROLE_ICONS[role];
                      return (
                        <RadioGroupItem
                          key={role}
                          value={role}
                          ref={i === 0 ? field.ref : undefined}
                          className={cn(
                            "border-input hover:bg-muted relative flex h-full flex-col items-start gap-2 rounded-xl border p-4 text-start transition-colors",
                            "data-[state=checked]:border-primary data-[state=checked]:bg-secondary data-[state=checked]:ring-primary data-[state=checked]:ring-1",
                          )}
                        >
                          <Icon className="size-8" label={null} />
                          <span className="font-semibold">
                            {t(`roles.${role}.title`)}
                          </span>
                          <span className="text-muted-foreground text-sm">
                            {t(`roles.${role}.description`)}
                          </span>
                          <span
                            aria-hidden
                            className="border-input absolute end-3 top-3 flex size-5 items-center justify-center rounded-full border"
                          >
                            <RadioGroupIndicator className="bg-primary size-2.5 rounded-full" />
                          </span>
                        </RadioGroupItem>
                      );
                    })}
                  </RadioGroup>
                </FormControl>
              </FormItem>
            )}
          />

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
