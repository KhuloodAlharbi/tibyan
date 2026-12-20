"use client";

import {
  DELETE_PROBLEMS,
  type DeleteProblem,
} from "@backend/regulations/config";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";

async function remove(path: string): Promise<DeleteProblem | null> {
  try {
    const response = await fetch(
      `/api/regulations/remove?${new URLSearchParams({ path })}`,
      { method: "DELETE" },
    );
    if (response.ok) return null;
    const problem = (
      (await response.json().catch(() => null)) as {
        problem?: string;
      } | null
    )?.problem;
    return DELETE_PROBLEMS.find((p) => p === problem) ?? "storage";
  } catch {
    return "storage";
  }
}

/** A delete button for one uploaded regulation, asking first. */
export function DeleteRegulation({
  path,
  title,
}: {
  path: string;
  title: string;
}) {
  const t = useTranslations("officer.regulations.delete");
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<DeleteProblem | null>(null);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const issue = await remove(path);
    setBusy(false);
    if (issue) return setProblem(issue);
    dialogRef.current?.close();
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          setProblem(null);
          dialogRef.current?.showModal();
        }}
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 aria-hidden />
        {t("button")}
        <span className="sr-only">
          : <bdi>{title}</bdi>
        </span>
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        className="bg-card text-foreground shadow-raised m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl p-6 backdrop:bg-black/50"
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {t("title")}
        </h2>
        <p className="mt-2 text-sm">
          {t.rich("body", {
            file: () => <bdi className="font-semibold">{title}</bdi>,
          })}
        </p>
        {problem && (
          <p role="alert" className="text-destructive mt-3 text-sm">
            {t(`problems.${problem}`)}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => dialogRef.current?.close()}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={confirm}
            className="bg-destructive hover:bg-destructive/90 text-white"
          >
            {busy ? t("deleting") : t("confirm")}
          </Button>
        </div>
      </dialog>
    </>
  );
}
