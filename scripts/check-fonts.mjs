// Runs before `npm run dev` and `npm run build` (predev / prebuild).
// The Thmanyah font files are licensed and git-ignored, so a fresh clone
// does not have them. Stop early with clear instructions instead of a
// cryptic next/font error.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "app", "fonts", "thmanyah");
const weights = ["Light", "Regular", "Medium", "Bold", "Black"];
const files = ["thmanyahsans", "thmanyahseriftext"].flatMap((family) =>
  weights.map((weight) => `${family}-${weight}.woff2`),
);

const missing = files.filter((file) => !existsSync(join(dir, file)));

if (missing.length > 0) {
  console.error(
    [
      "",
      "Thmanyah font files missing. Each developer must download them from the official",
      "thmanyah website and place the Sans woff2 files in app/fonts/thmanyah/",
      "(Thmanyah Serif Text woff2 files go in the same folder.)",
      "",
      "Missing:",
      ...missing.map((file) => `  - app/fonts/thmanyah/${file}`),
      "",
      "Download: https://thmanyah.com  (never share or commit the files; see README)",
      "",
    ].join("\n"),
  );
  process.exit(1);
}
