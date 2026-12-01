/**
 * Copies bundled skill assets from `assets/skills/` into `dist/assets/skills/`
 * so the runtime package can resolve them relative to `import.meta.url` in
 * both source and built forms.
 */

import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(__dirname, "..");
const src = join(packageRoot, "assets", "skills");
const dest = join(packageRoot, "dist", "assets", "skills");

if (existsSync(src)) {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
  console.log(`Copied bundled skills to ${dest}`);
} else {
  console.warn(`Warning: ${src} does not exist, skipping asset copy.`);
}

const legalDocsSrc = join(packageRoot, "assets", "legal-docs");
const legalDocsDest = join(packageRoot, "dist", "assets", "legal-docs");
if (existsSync(legalDocsSrc)) {
  mkdirSync(legalDocsDest, { recursive: true });
  cpSync(legalDocsSrc, legalDocsDest, { recursive: true });
  console.log(`Copied legal docs to ${legalDocsDest}`);
}
