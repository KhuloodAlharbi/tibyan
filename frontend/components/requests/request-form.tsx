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
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Control, useForm, useWatch } from "react-hook-form";

import { Notice } from "@/components/auth/auth-ui";
import { NavyPage } from "@/components/portal/navy-page";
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

import {
  attachedFile,
  DocumentSlot,
  type FileUpload,
  releaseFile,
  RequiredMark,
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

/** Solid, never grayed out: the button validates on click instead. */
const PRIMARY = "bg-primary hover:bg-primary/90 h-12 w-full bg-none text-base";

const FIELD =
  "bg-muted/40 hover:border-brand-navy/40 focus-visible:bg-card h-12 rounded-lg px-4 text-base";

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
    Object.values(form.getValues("documents")).forEach(
      (file) => file && releaseFile(file),
    );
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

  return (
    <NavyPage title={t("title")} description={t("description")}>
      <Form {...form}>
        <form
          ref={formRef}
          noValidate
          onSubmit={(ev) => form.handleSubmit(onSubmit, focusFirstError)(ev)}
          // A file dropped beside a page must not open in the browser.
          onDragOver={(ev) => ev.preventDefault()}
          onDrop={(ev) => ev.preventDefault()}
          className="section-navy @container bg-transparent!"
        >
          <div className="grid items-start gap-x-7 gap-y-10 @[40rem]:grid-cols-[minmax(0,1fr)_13rem] @3xl:grid-cols-[minmax(0,1fr)_16rem] @3xl:gap-x-10 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-w-0 flex-col gap-10">
              {(notice || (continuing && draftId)) && (
                <div
                  ref={noticeRef}
                  tabIndex={-1}
                  className="section-light -mb-4 outline-none"
                >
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

              <UploadContext
                value={{
                  uploads,
                  locked,
                  checking: phase === "checking",
                  onRetry: () => formRef.current?.requestSubmit(),
                }}
              >
                {/* No edits while uploading: the server already has these answers. */}
                <fieldset disabled={locked} className="contents">
                  {/* a. Request details */}
                  <section className="section-light bg-card overflow-hidden rounded-2xl shadow-xl">
                    <header className="border-border bg-muted/60 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-6 py-4 @lg:px-8">
                      <h2 className="text-lg font-semibold">
                        {t("sections.details")}
                      </h2>
                      <p className="text-muted-foreground text-xs">
                        {t("number.label")}:{" "}
                        {draftId ? (
                          <bdi
                            dir="ltr"
                            className="text-foreground font-semibold"
                          >
                            {draftId}
                          </bdi>
                        ) : (
                          t("number.pending")
                        )}
                      </p>
                    </header>
                    <div className="grid gap-x-5 gap-y-6 px-6 pt-5 pb-7 @lg:px-8 @3xl:grid-cols-2">
                      <p className="text-muted-foreground text-xs @3xl:col-span-2">
                        {t.rich("requiredNote", {
                          mark: () => (
                            <span className="text-destructive text-sm font-bold">
                              *
                            </span>
                          ),
                        })}
                      </p>
                      <FormField
                        control={form.control}
                        name="requestTitle"
                        render={({ field }) => (
                          <FormItem className="content-start">
                            <FormLabel>
                              {t("fields.requestTitle")}
                              <RequiredMark />
                            </FormLabel>
                            <FormControl>
                              <Input
                                aria-required
                                autoComplete="off"
                                maxLength={200}
                                placeholder={t("placeholders.requestTitle")}
                                {...field}
                                className={FIELD}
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
                          <FormItem className="content-start">
                            <FormLabel>
                              {t("fields.providerName")}
                              <RequiredMark />
                            </FormLabel>
                            <FormControl>
                              <Input
                                aria-required
                                autoComplete="organization"
                                placeholder={t("placeholders.providerName")}
                                {...field}
                                className={FIELD}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="requestDescription"
                        render={({ field }) => (
                          <FormItem className="content-start @3xl:col-span-2">
                            <FormLabel>
                              {t("fields.requestDescription")}
                              <RequiredMark />
                            </FormLabel>
                            <FormControl>
                              <Textarea
                                aria-required
                                placeholder={t(
                                  "placeholders.requestDescription",
                                )}
                                {...field}
                                className={`${FIELD} field-sizing-content h-auto max-h-96 min-h-36 resize-none py-3 leading-7`}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </section>

                  {/* b. Documents */}
                  <section className="flex flex-col gap-5">
                    <header className="flex flex-col gap-1">
                      <h2 className="text-xl font-semibold">
                        {t("sections.documents")}
                      </h2>
                      <p className="text-muted-foreground text-sm">
                        {t("documentsHint")}
                      </p>
                    </header>
                    <div className="grid grid-cols-2 gap-x-5 gap-y-7 @lg:grid-cols-4 @[40rem]:gap-x-3.5 @3xl:gap-x-5">
                      {requestConfig.requiredDocuments.map((key) => (
                        <FormField
                          key={key}
                          control={form.control}
                          name={`documents.${key}`}
                          render={({ field }) => (
                            <FormItem className="min-w-0 content-start">
                              <DocumentSlot
                                label={t(`documents.${key}`)}
                                value={field.value}
                                onChange={field.onChange}
                              />
                            </FormItem>
                          )}
                        />
                      ))}
                    </div>
                  </section>
                </fieldset>
              </UploadContext>
            </div>

            <aside className="mx-auto flex w-full max-w-80 flex-col gap-5 @[40rem]:sticky @[40rem]:top-20">
              <Progress control={form.control} />
              <div className="flex flex-col gap-3">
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
                {phase === "uploading" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full bg-transparent"
                    onClick={cancelUpload}
                  >
                    {t("actions.cancelUpload")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full bg-transparent"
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
              </div>
              <section className="border-border border-t pt-5">
                <h2 className="text-sm font-semibold">{t("next.title")}</h2>
                <ol className="text-muted-foreground marker:text-brand-teal mt-3 flex list-decimal flex-col gap-2 ps-5 text-sm marker:font-semibold">
                  <li>{t("next.step1")}</li>
                  <li>{t("next.step2")}</li>
                  <li>{t("next.step3")}</li>
                </ol>
              </section>
            </aside>
          </div>
        </form>
      </Form>
    </NavyPage>
  );
}

/** How much is filled in. Apart, so typing redraws only this. */
function Progress({ control }: { control: Control<RequestFormValues> }) {
  const t = useTranslations("requests.form.progress");
  const [title, provider, description, documents] = useWatch({
    control,
    name: ["requestTitle", "providerName", "requestDescription", "documents"],
  });
  const parts = [
    title.trim(),
    provider.trim(),
    description.trim(),
    ...requestConfig.requiredDocuments.map((key) => documents[key]),
  ];
  const done = parts.filter(Boolean).length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg font-semibold">
        {done === parts.length
          ? t("ready")
          : t("count", { done, total: parts.length })}
      </p>
      <div aria-hidden className="flex gap-1">
        {parts.map((_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i < done ? "bg-brand-teal" : "bg-white/15"}`}
          />
        ))}
      </div>
    </div>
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
