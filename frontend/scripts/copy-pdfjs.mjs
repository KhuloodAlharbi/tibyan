// Runs after npm install (and before dev/build). pdf.js needs some files at
// run time that it fetches by URL: the image decoders for scanned pages
// (wasm/), fonts that a PDF doesn't embed (standard_fonts/), character maps
// for CJK and other non-Latin encodings (cmaps/) and colour profiles (iccs/).
// Copy them from the installed pdfjs-dist to public/pdfjs/ so the app serves
// them as static files, always matching the installed version.
// public/pdfjs/ is git-ignored.
import {
  cpSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const frontend = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(frontend, "node_modules", "pdfjs-dist");
const target = join(frontend, "public", "pdfjs");
const FOLDERS = ["wasm", "standard_fonts", "cmaps", "iccs"];

if (existsSync(source)) {
  const { version } = JSON.parse(
    readFileSync(join(source, "package.json"), "utf8"),
  );
  const stamp = join(target, "VERSION");
  const copied = existsSync(stamp) && readFileSync(stamp, "utf8") === version;
  if (!copied) {
    rmSync(target, { recursive: true, force: true });
    for (const folder of FOLDERS) {
      cpSync(join(source, folder), join(target, folder), { recursive: true });
    }
    writeFileSync(stamp, version);
    console.log(`Copied pdf.js ${version} files to public/pdfjs`);
  }
}
