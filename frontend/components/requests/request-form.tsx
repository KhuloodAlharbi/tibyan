"use client";

import { requestConfig } from "@backend/config/requests";
import {
  completeSubmission,
  saveDraftAction,
  startSubmission,
} from "@backend/requests/actions";
import {
  EMPTY_REQUEST,
  type RequestFormValues,
  submitSchema,
} from "@backend/requests/schema";
import type {
  FailReason,
  RequestState,
  RequestSummary,
  UploadTarget,
} from "@backend/requests/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { Notice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { uploadFile } from "@/lib/upload";
import { cn } from "@/lib/utils";

import {
  attachedFile,
  DocumentSlot,
  type FileUpload,
  UploadContext,
} from "./file-drop";
import { RequestConfirmation } from "./request-confirmation";

type FormNotice =
  | { kind: "draft-saved"; id: string }
  | { kind: "upload-failed" }
  | { kind: "files-rejected" }
  | { kind: "cancelled"; id: string }
  | { kind: "storage" }
  | { kind: "error" };

const noticeFor = (reason?: FailReason): FormNotice =>
  reason === "storage" ? { kind: "storage" } : { kind: "error" };

/** Files uploaded at the same time. */
const PARALLEL_UPLOADS = 3;

/** Solid navy, never grayed out: the button validates on click instead. */
const PRIMARY = "bg-primary hover:bg-primary/90 bg-none";

export function RequestForm({
  draftId: initialDraftId,
  initialStatus,
  initialValues,
}: {
  /** Set when continuing a saved draft or an unfinished submission */
  draftId?: string;
  initialStatus?: RequestState;
  initialValues?: RequestFormValues;
}) {
  const t = useTranslations("requests.form");
  const e = useTranslations("requests.form.errors");
  const formRef = useRef<HTMLFormElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [draftId, setDraftId] = useState(initialDraftId);
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [busy, setBusy] = useState<"draft" | "submit" | null>(null);
  const [submitted, setSubmitted] = useState<RequestSummary | null>(null);
  // Continuing a saved request: say so until the next action.
  const [continuing, setContinuing] = useState(Boolean(initialDraftId));

  // Uploads: per-file progress, and what's already in storage.
  const [phase, setPhase] = useState<"idle" | "uploading" | "checking">("idle");
  const [uploads, setUploads] = useState<Record<string, FileUpload>>({});
  const uploaded = useRef(new Map<string, string>()); // file key → blob path
  const abortRef = useRef<AbortController | null>(null);
  const locked = phase !== "idle";

  const schema = useMemo(() => submitSchema((key) => e(key)), [e]);
  const form = useForm<RequestFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initialValues ?? EMPTY_REQUEST,
    // We scroll to the first error in page order ourselves.
    shouldFocusError: false,
  });
  const documents = useWatch({ control: form.control, name: "documents" });

  const { submitCount } = form.formState;
  const pendingFocus = useRef(false);
  const [focusTick, setFocusTick] = useState(0);

  function focusFirstError() {
    pendingFocus.current = true;
    setFocusTick((n) => n + 1);
  }

  // Scroll to the first error in page order once it's on screen.
  // (react-hook-form renders errors after it calls onInvalid.)
  useEffect(() => {
    if (!pendingFocus.current) return;
    const el = firstError(formRef.current);
    if (!el) return;
    pendingFocus.current = false;
    reveal(el);
  }, [focusTick, submitCount]);

  // Warn before leaving mid-upload. Leaving is safe (nothing is submitted
  // until request.json is written), but the upload would stop.
  useEffect(() => {
    if (!locked) return;
    const warn = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [locked]);

  function setUpload(key: string, state: FileUpload) {
    setUploads((prev) => ({ ...prev, [key]: state }));
  }

  function showNotice(next: FormNotice) {
    setNotice(next);
    requestAnimationFrame(() => reveal(noticeRef.current));
  }

  // 1. Get upload links, 2. upload each file to storage, 3. the server
  // checks the files and writes request.json. Submitting again (or Retry)
  // continues the same request and skips files already uploaded.
  async function onSubmit(values: RequestFormValues) {
    if (busy) return;
    setBusy("submit");
    setNotice(null);
    setContinuing(false);

    const start = await startSubmission(values, draftId).catch(() => null);
    if (!start?.ok) {
      setBusy(null);
      showNotice(noticeFor(start?.reason));
      return;
    }
    const requestId = start.requestId;
    setDraftId(requestId);
    // A reload continues this request.
    window.history.replaceState(
      null,
      "",
      `?draft=${encodeURIComponent(requestId)}`,
    );

    setPhase("uploading");
    const isUploaded = (u: UploadTarget) =>
      uploaded.current.get(u.key) === u.blobPath;
    setUploads(
      Object.fromEntries(
        start.uploads.map((u) => [
          u.key,
          isUploaded(u) ? { phase: "done" } : { phase: "waiting" },
        ]),
      ),
    );
    const controller = new AbortController();
    abortRef.current = controller;
    let failed = false;
    const queue = start.uploads.filter((u) => !isUploaded(u));
    const worker = async () => {
      for (let u = queue.shift(); u; u = queue.shift()) {
        const file = attachedFile(u.key);
        const outcome = file
          ? await uploadFile(file, u, {
              signal: controller.signal,
              onProgress: (progress) =>
                setUpload(u.key, { phase: "uploading", progress }),
            })
          : "failed";
        if (outcome === "done") {
          uploaded.current.set(u.key, u.blobPath);
          setUpload(u.key, { phase: "done" });
        } else if (outcome !== "cancelled") {
          failed = true;
          setUpload(u.key, { phase: "failed" });
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, worker));
    abortRef.current = null;

    if (controller.signal.aborted) {
      // Keep the finished files; the others just show as attached again.
      setUploads((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([, s]) => s.phase === "done"),
        ),
      );
      setPhase("idle");
      setBusy(null);
      showNotice({ kind: "cancelled", id: requestId });
      return;
    }
    if (failed) {
      setPhase("idle");
      setBusy(null);
      showNotice({ kind: "upload-failed" });
      return;
    }

    setPhase("checking");
    const result = await completeSubmission(requestId).catch(() => null);
    setPhase("idle");
    setBusy(null);
    if (result?.ok) {
      uploaded.current.clear();
      setUploads({});
      setSubmitted(result.request);
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    if (result?.reason === "files") {
      for (const { key, problem } of result.rejected) {
        uploaded.current.delete(key);
        setUpload(
          key,
          problem === "missing"
            ? { phase: "failed" }
            : { phase: "rejected", problem },
        );
      }
      showNotice({ kind: "files-rejected" });
      return;
    }
    showNotice(noticeFor(result?.reason));
  }

  function cancelUpload() {
    abortRef.current?.abort();
  }

  async function onSaveDraft() {
    if (busy) return;
    const values = form.getValues();
    if (!values.providerName.trim()) {
      form.setError("providerName", { message: e("draftNeedsName") });
      focusFirstError();
      return;
    }
    setBusy("draft");
    setContinuing(false);
    const result = await saveDraftAction(values, draftId).catch(() => null);
    setBusy(null);
    if (result?.ok) {
      setDraftId(result.request.id);
      // Keep the draft in the address bar so a reload continues it.
      window.history.replaceState(
        null,
        "",
        `?draft=${encodeURIComponent(result.request.id)}`,
      );
      showNotice({ kind: "draft-saved", id: result.request.id });
      return;
    }
    showNotice(noticeFor(result?.reason));
  }

  function startAnother() {
    form.reset(EMPTY_REQUEST);
    setSubmitted(null);
    setDraftId(undefined);
    setContinuing(false);
    setNotice(null);
    uploaded.current.clear();
    setUploads({});
    window.history.replaceState(null, "", window.location.pathname);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  if (submitted) {
    return (
      <RequestConfirmation request={submitted} onStartAnother={startAnother} />
    );
  }

  const requiredDone = requestConfig.requiredDocuments.filter(
    (key) => documents[key] !== null,
  ).length;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-3 pb-8 sm:px-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t("title")}
        </h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Form {...form}>
          <form
            ref={formRef}
            noValidate
            onSubmit={(ev) => form.handleSubmit(onSubmit, focusFirstError)(ev)}
            className="flex flex-col gap-6"
          >
            {(notice || (continuing && draftId)) && (
              <div ref={noticeRef} tabIndex={-1} className="outline-none">
                {notice?.kind === "draft-saved" ? (
                  <Notice tone="success">
                    {t("notices.draftSaved", { id: notice.id })}
                  </Notice>
                ) : notice?.kind === "cancelled" ? (
                  <Notice tone="info">
                    {t("notices.cancelled", { id: notice.id })}
                  </Notice>
                ) : notice ? (
                  <Notice tone="error">
                    {t(
                      {
                        "upload-failed": "notices.uploadFailed",
                        "files-rejected": "notices.filesRejected",
                        storage: "notices.storage",
                        error: "notices.error",
                      }[notice.kind],
                    )}
                  </Notice>
                ) : (
                  <Notice tone="info">
                    {t(
                      initialStatus === "uploading"
                        ? "notices.continuingUpload"
                        : "notices.continuing",
                      { id: draftId! },
                    )}
                  </Notice>
                )}
              </div>
            )}

            <p className="text-muted-foreground text-sm">{t("allRequired")}</p>

            <UploadContext
              value={{
                uploads,
                locked,
                onRetry: () => formRef.current?.requestSubmit(),
              }}
            >
              {/* No edits while uploading: the server already has these answers. */}
              <fieldset disabled={locked} className="contents">
                {/* a. Request details */}
                <Card title={t("sections.details")}>
                  <FormField
                    control={form.control}
                    name="requestTitle"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("fields.requestTitle")}</FormLabel>
                        <FormControl>
                          <Input
                            autoComplete="off"
                            maxLength={200}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="providerName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("fields.providerName")}</FormLabel>
                        <FormControl>
                          <Input autoComplete="organization" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="requestDescription"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("fields.requestDescription")}</FormLabel>
                        <FormControl>
                          <Textarea
                            rows={4}
                            placeholder={t("placeholders.requestDescription")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </Card>

                {/* b. Documents */}
                <Card
                  title={t("sections.documents")}
                  description={t("documentsHint")}
                >
                  {requestConfig.requiredDocuments.map((key) => (
                    <FormField
                      key={key}
                      control={form.control}
                      name={`documents.${key}`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t(`documents.${key}`)}</FormLabel>
                          <DocumentSlot
                            value={field.value}
                            onChange={field.onChange}
                          />
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ))}
                </Card>
              </fieldset>
            </UploadContext>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              {phase === "uploading" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={cancelUpload}
                >
                  {t("actions.cancelUpload")}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={onSaveDraft}
                  aria-disabled={busy !== null}
                  aria-busy={busy === "draft"}
                >
                  {busy === "draft" && (
                    <Loader2 className="animate-spin" aria-hidden />
                  )}
                  {busy === "draft"
                    ? t("actions.saving")
                    : t("actions.saveDraft")}
                </Button>
              )}
              <Button
                type="submit"
                size="lg"
                aria-disabled={busy !== null}
                aria-busy={busy === "submit"}
                className={PRIMARY}
              >
                {busy === "submit" && (
                  <Loader2 className="animate-spin" aria-hidden />
                )}
                {phase === "uploading"
                  ? t("actions.uploading")
                  : phase === "checking"
                    ? t("actions.checking")
                    : busy === "submit"
                      ? t("actions.submitting")
                      : t("actions.submit")}
              </Button>
            </div>
          </form>
        </Form>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
          <section className="bg-card border-border rounded-2xl border p-6">
            <h2 className="font-semibold">{t("aside.requiredDocuments")}</h2>
            <p className="text-muted-foreground mt-1 text-xs">
              {t("aside.progress", {
                done: requiredDone,
                total: requestConfig.requiredDocuments.length,
              })}
            </p>
            <ul className="mt-4 flex flex-col gap-3 text-sm">
              {requestConfig.requiredDocuments.map((key) => {
                const done = documents[key] !== null;
                return (
                  <li key={key} className="flex items-start gap-2.5">
                    {done ? (
                      <CheckCircle2
                        className="text-compliant-foreground mt-0.5 size-4 shrink-0"
                        aria-hidden
                      />
                    ) : (
                      <Circle
                        className="text-muted-foreground mt-0.5 size-4 shrink-0"
                        aria-hidden
                      />
                    )}
                    <span className={cn(!done && "text-muted-foreground")}>
                      {t(`documents.${key}`)}
                      <span className="sr-only">
                        {" "}
                        {done ? t("aside.attached") : t("aside.missing")}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="section-navy rounded-2xl p-6">
            <h2 className="font-semibold">{t("aside.nextTitle")}</h2>
            <ol className="text-muted-foreground mt-3 flex list-decimal flex-col gap-2 ps-5 text-sm">
              <li>{t("aside.next1")}</li>
              <li>{t("aside.next2")}</li>
              <li>{t("aside.next3")}</li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Card({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card border-border flex flex-col gap-5 rounded-2xl border p-6 sm:p-8">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && (
          <p className="text-muted-foreground text-sm">{description}</p>
        )}
      </header>
      {children}
    </section>
  );
}

function firstError(form: HTMLFormElement | null) {
  const el = form?.querySelector<HTMLElement>(
    '[aria-invalid="true"],[data-invalid]',
  );
  // A radio group is marked invalid as a whole; focus its first option.
  return el?.matches("input,textarea,button")
    ? el
    : (el?.querySelector<HTMLElement>("input,textarea,button") ?? el ?? null);
}

/** Jump (not glide) to an element and focus it. A smooth scroll can be cut short. */
function reveal(el: HTMLElement | null) {
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "instant" });
  el.focus({ preventScroll: true });
}
