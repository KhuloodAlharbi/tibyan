import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import createNextIntlPlugin from "next-intl/plugin";

// The app lives in frontend/, but it also builds ../backend and reads
// ../docs/schemas, so the root for resolving and tracing is the repo root.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The compliance agent's libraries are loaded by Node at run time, not
  // bundled: LangChain's tracing client imports an optional package ("ws").
  serverExternalPackages: [
    "@langchain/langgraph",
    "@langchain/core",
    "langsmith",
  ],
  // Hide the floating "N" dev menu. Build/runtime errors still show.
  devIndicators: false,
  turbopack: {
    root: repoRoot,
  },
  outputFileTracingRoot: repoRoot,
};

export default withNextIntl(nextConfig);
