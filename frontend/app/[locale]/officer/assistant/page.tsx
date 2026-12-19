import { isAssistantConnected } from "@backend/assistant/ask";
import { listChats } from "@backend/assistant/chats";
import { listRegulations } from "@backend/assistant/regulations";
import { listRequests } from "@backend/requests/store";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AssistantWorkspace } from "@/components/assistant/assistant-workspace";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "assistant" });
  return { title: t("metaTitle") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  // Settings and lists are read per visit, never at build time.
  await connection();
  const [chats, requests, regulations] = await Promise.all([
    // The chat still works without these lists.
    listChats().catch((error) => {
      console.error("[assistant] couldn't list the chats", error);
      return [];
    }),
    listRequests().catch(() => []),
    listRegulations(),
  ]);
  return (
    <AssistantWorkspace
      connected={isAssistantConnected()}
      chats={chats}
      requests={requests
        .filter((r) => r.status !== "draft" && r.status !== "uploading")
        .map((r) => ({ id: r.id, title: r.requestTitle }))}
      regulations={regulations}
    />
  );
}
