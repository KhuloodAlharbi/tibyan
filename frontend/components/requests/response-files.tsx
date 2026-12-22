import { responseFileKinds } from "@backend/compliance-agent/files";
import { getTranslations } from "next-intl/server";

/** What the officer sent with the latest decision. */
export async function ResponseFiles({ requestId }: { requestId: string }) {
  // The request page must still open if this can't be read.
  const kinds = await responseFileKinds(requestId).catch(() => []);
  if (!kinds.length) return null;
  const t = await getTranslations("requests.responseFiles");

  return (
    <section className="bg-card border-border flex flex-col gap-3 rounded-2xl border p-6 sm:p-8">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      {kinds.map((kind) => {
        const href = `/api/compliance/response?request=${requestId}&file=${kind}`;
        return (
          <p key={kind} className="flex flex-wrap gap-4 text-sm">
            <span className="font-medium">{t(kind)}</span>
            <a className="underline" href={href} target="_blank" rel="noreferrer">{t("view")}</a>
            <a className="underline" href={`${href}&download=1`}>{t("download")}</a>
          </p>
        );
      })}
    </section>
  );
}
