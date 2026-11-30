"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Circle, Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Decision, Request } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormDescription,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { authConfig, isAllowedWorkEmail } from "@/config/auth";
import { siteConfig } from "@/config/site";
import { Link, useRouter } from "@/i18n/navigation";
import { rememberSubmittedRequest, requestAccess } from "@/lib/auth";
import { cn } from "@/lib/utils";

import {
  AUTH_LINK,
  AUTH_PRIMARY,
  AuthHeading,
  Notice,
  PasswordInput,
  SubmitButton,
} from "./auth-ui";
import { EMAIL_INPUT_PROPS } from "./signin-form";

const PASSWORD_RULES = [
  { key: "length", test: (p: string) => p.length >= 8 },
  { key: "number", test: (p: string) => /\d/.test(p) },
  { key: "capital", test: (p: string) => /[A-Z]/.test(p) },
  { key: "symbol", test: (p: string) => /[^A-Za-z0-9]/.test(p) },
] as const;

const ROLES = [
  { value: "employee", Icon: Request },
  { value: "officer", Icon: Decision },
] as const;

export function RegisterForm() {
  const t = useTranslations("auth.register");
  const v = useTranslations("auth.validation");
  const common = useTranslations("common");
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [failed, setFailed] = useState(false);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const roleRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const schema = useMemo(
    () =>
      z
        .object({
          role: z.enum(["employee", "officer"], { error: t("errors.role") }),
          fullName: z.string().trim().min(2, t("errors.fullName")),
          email: z
            .string()
            .trim()
            .min(1, v("emailRequired"))
            .pipe(z.email(v("emailInvalid")))
            .refine(isAllowedWorkEmail, t("errors.emailDomain")),
          department: z.enum(authConfig.departments, {
            error: t("errors.department"),
          }),
          employeeId: z
            .string()
            .trim()
            .min(1, t("errors.employeeIdRequired"))
            .regex(/^[A-Za-z0-9-]{3,20}$/, t("errors.employeeIdFormat")),
          password: z
            .string()
            .min(8, t("errors.passwordLength"))
            .regex(/\d/, t("errors.passwordNumber"))
            .regex(/[A-Z]/, t("errors.passwordCapital"))
            .regex(/[^A-Za-z0-9]/, t("errors.passwordSymbol")),
          confirmPassword: z.string().min(1, t("errors.confirmRequired")),
          acknowledge: z.boolean().refine((a) => a, t("errors.acknowledge")),
        })
        .refine((x) => x.password === x.confirmPassword, {
          path: ["confirmPassword"],
          message: t("errors.mismatch"),
          // Zod skips object checks while any field is invalid; run this one
          // as soon as both password fields have a value, so the mismatch
          // shows together with the other errors.
          when: ({ value }) => {
            const x = value as {
              password?: unknown;
              confirmPassword?: unknown;
            };
            return (
              typeof x.password === "string" &&
              typeof x.confirmPassword === "string" &&
              x.confirmPassword.length > 0
            );
          },
        }),
    [t, v],
  );
  type Values = z.input<typeof schema>;
  type Parsed = z.output<typeof schema>;

  const form = useForm<Values, unknown, Parsed>({
    resolver: zodResolver(schema),
    defaultValues: {
      role: undefined,
      fullName: "",
      email: "",
      department: undefined,
      employeeId: "",
      password: "",
      confirmPassword: "",
      acknowledge: false,
    },
  });
  const password = useWatch({ control: form.control, name: "password" }) ?? "";
  const submitting = form.formState.isSubmitting;

  function goTo(next: 1 | 2) {
    setStep(next);
    // Move focus to the new step's heading for keyboard/screen reader users.
    requestAnimationFrame(() => stepHeadingRef.current?.focus());
  }

  async function onContinue() {
    const ok = await form.trigger("role");
    if (ok) {
      goTo(2);
    } else {
      roleRefs.current.employee?.focus();
    }
  }

  async function onSubmit(values: Parsed) {
    setFailed(false);
    try {
      await requestAccess({
        role: values.role,
        fullName: values.fullName,
        email: values.email,
        department: values.department,
        employeeId: values.employeeId,
        password: values.password,
      });
      // The status screen reads the role to show the right next step
      // (employee: verify email; officer: pending admin approval).
      rememberSubmittedRequest({ email: values.email, role: values.role });
      router.push("/register/submitted");
    } catch {
      setFailed(true);
    }
  }

  const domains = authConfig.allowedEmailDomains.map((d) => `@${d}`).join(", ");

  return (
    <>
      <AuthHeading title={t("title")} description={t("description")} />

      {/* Progress */}
      <div className="mb-6 flex flex-col gap-2">
        <p className="text-muted-foreground text-sm font-medium">
          {t("stepOf", { step: String(step), total: "2" })}
        </p>
        <div className="flex gap-2" aria-hidden>
          {[1, 2].map((n) => (
            <span
              key={n}
              className={cn(
                "h-1 flex-1 rounded-full transition-colors",
                n <= step ? "bg-primary" : "bg-border",
              )}
            />
          ))}
        </div>
      </div>

      <Form {...form}>
        <form
          noValidate
          onSubmit={
            step === 1
              ? (event) => {
                  // Enter on step 1 continues instead of validating step 2.
                  event.preventDefault();
                  void onContinue();
                }
              : form.handleSubmit(onSubmit)
          }
          className="flex flex-col gap-5"
        >
          <h2
            ref={stepHeadingRef}
            tabIndex={-1}
            className="text-lg font-semibold outline-none"
          >
            {step === 1 ? t("roleHeading") : t("detailsHeading")}
          </h2>

          {failed && <Notice tone="error">{t("failed")}</Notice>}

          {/* ---------------- Step 1 ---------------- */}
          <div hidden={step !== 1} className="flex flex-col gap-5">
            <FormField
              control={form.control}
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="sr-only">{t("roleLabel")}</FormLabel>
                  <FormControl>
                    <RadioGroup
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                      aria-label={t("roleLabel")}
                      className="gap-3"
                    >
                      {ROLES.map(({ value, Icon }) => (
                        <div key={value} className="flex flex-col gap-2">
                          <RadioGroupItem
                            value={value}
                            ref={(el) => {
                              roleRefs.current[value] = el;
                            }}
                            className={cn(
                              "border-input hover:bg-muted flex w-full items-center gap-4 rounded-xl border p-4 text-start transition-colors",
                              "data-[state=checked]:border-primary data-[state=checked]:bg-secondary data-[state=checked]:ring-primary data-[state=checked]:ring-1",
                            )}
                          >
                            <Icon className="size-8 shrink-0" label={null} />
                            <span className="flex flex-1 flex-col gap-0.5">
                              <span className="font-semibold">
                                {t(`${value}Title`)}
                              </span>
                              <span className="text-muted-foreground text-sm">
                                {t(`${value}Description`)}
                              </span>
                            </span>
                            <span
                              aria-hidden
                              className="border-input flex size-5 shrink-0 items-center justify-center rounded-full border"
                            >
                              <RadioGroupIndicator className="bg-primary size-2.5 rounded-full" />
                            </span>
                          </RadioGroupItem>
                          {value === "officer" && (
                            <p className="text-review-foreground flex items-center gap-1.5 ps-1 text-sm">
                              <Clock className="size-3.5" aria-hidden />
                              {t("officerNote")}
                            </p>
                          )}
                        </div>
                      ))}
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="button"
              size="lg"
              className={cn("w-full", AUTH_PRIMARY)}
              onClick={onContinue}
            >
              {t("continue")}
            </Button>
          </div>

          {/* ---------------- Step 2 ---------------- */}
          {step === 2 && (
            <div className="flex flex-col gap-5">
              <FormField
                control={form.control}
                name="fullName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("fullName")}</FormLabel>
                    <FormControl>
                      <Input autoComplete="name" {...field} />
                    </FormControl>
                    <FormMessage />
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
                      <Input {...EMAIL_INPUT_PROPS} {...field} />
                    </FormControl>
                    <FormDescription>
                      {t.rich("emailHint", {
                        domains,
                        ltr: (chunks) => (
                          <bdi dir="ltr" className="font-medium">
                            {chunks}
                          </bdi>
                        ),
                      })}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid gap-5 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="department"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("department")}</FormLabel>
                      <Select
                        value={field.value ?? ""}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                            <SelectValue
                              placeholder={t("departmentPlaceholder")}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {authConfig.departments.map((d) => (
                            <SelectItem key={d} value={d}>
                              {t(`departments.${d}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="employeeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("employeeId")}</FormLabel>
                      <FormControl>
                        {/* IDs use Latin letters and digits in both languages */}
                        <Input
                          autoComplete="off"
                          dir="ltr"
                          className="rtl:text-end"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("password")}</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete="new-password" {...field} />
                    </FormControl>
                    <FormDescription className="sr-only">
                      {t("passwordHint")}
                    </FormDescription>
                    <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                      {PASSWORD_RULES.map((rule) => {
                        const met = rule.test(password);
                        return (
                          <li
                            key={rule.key}
                            data-rule={rule.key}
                            className={cn(
                              "flex items-center gap-1.5",
                              met
                                ? "text-compliant-foreground"
                                : "text-muted-foreground",
                            )}
                          >
                            {met ? (
                              <Check
                                className="size-3.5"
                                strokeWidth={3}
                                aria-hidden
                              />
                            ) : (
                              <Circle className="size-3.5" aria-hidden />
                            )}
                            {t(`rules.${rule.key}`)}
                            <span className="sr-only" data-rule-state>
                              {met ? t("ruleMet") : t("ruleNotMet")}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("confirmPassword")}</FormLabel>
                    <FormControl>
                      <PasswordInput autoComplete="new-password" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="acknowledge"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-start gap-3">
                      <FormControl>
                        <Checkbox
                          ref={field.ref}
                          checked={field.value}
                          onCheckedChange={(c) => field.onChange(c === true)}
                          className="mt-0.5"
                        />
                      </FormControl>
                      <FormLabel className="leading-snug font-normal">
                        {t("acknowledge")}
                      </FormLabel>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => goTo(1)}
                  disabled={submitting}
                >
                  {t("back")}
                </Button>
                <SubmitButton
                  loading={submitting}
                  loadingText={t("submitting")}
                  className="flex-1"
                >
                  {t("submit")}
                </SubmitButton>
              </div>
            </div>
          )}
        </form>
      </Form>

      <p className="text-muted-foreground mt-8 text-center text-sm">
        {t("haveAccess")}{" "}
        <Link href={siteConfig.signInUrl} className={AUTH_LINK}>
          {common("signIn")}
        </Link>
      </p>
    </>
  );
}
