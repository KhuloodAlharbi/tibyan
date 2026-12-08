import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import nextConfig from "eslint-config-next";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import unusedImports from "eslint-plugin-unused-imports";

const frontendDir = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Lives in frontend/ but lints frontend/ and backend/: `npm run lint` runs
// ESLint from the repo root with this config, so paths here are relative to
// the repo root.
const eslintConfig = [
  ...nextConfig,
  {
    // ESLint runs from the repo root, which has no node_modules: point the
    // JS parser's Babel preset at frontend/node_modules.
    files: ["**/*.{js,jsx,mjs}"],
    languageOptions: {
      parserOptions: {
        babelOptions: {
          cwd: frontendDir,
          presets: [require.resolve("next/babel")],
          caller: { supportsTopLevelAwait: true },
        },
      },
    },
  },
  {
    ignores: ["frontend/.next/", "frontend/.vercel/", "**/node_modules/"],
  },
  {
    settings: { next: { rootDir: "frontend" } },
  },
  {
    plugins: {
      "simple-import-sort": simpleImportSort,
      "unused-imports": unusedImports,
    },
    rules: {
      "no-unused-vars": "off",
      "simple-import-sort/exports": "error",
      "simple-import-sort/imports": "error",
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "warn",
        {
          args: "after-used",
          argsIgnorePattern: "^_",
          vars: "all",
          varsIgnorePattern: "^_",
        },
      ],
    },
  },
];

export default eslintConfig;
