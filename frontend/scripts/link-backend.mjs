// Runs after npm install (and before dev/build). The backend code lives in
// ../backend but uses the libraries installed here, so link
// backend/node_modules -> frontend/node_modules. Node finds libraries by
// looking for node_modules next to the file, then in parent folders.
// The link is git-ignored. A "junction" on Windows needs no admin rights;
// on macOS/Linux it's a normal folder symlink.
import { existsSync, lstatSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const frontend = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(frontend, "node_modules");
const link = join(frontend, "..", "backend", "node_modules");

let present = false;
try {
  lstatSync(link);
  present = true;
} catch {
  // missing
}

if (!present && existsSync(target)) {
  symlinkSync(target, link, "junction");
  console.log("Linked backend/node_modules -> frontend/node_modules");
}
