/**
 * Resource resolution for the maverick-runtime package.
 *
 * Resolves bundled skills and legal/SDK documentation roots using
 * `import.meta.url` so paths work from both `src/` (dev) and `dist/`
 * (built package) and from any CWD.
 */

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Resolves the bundled skills directory.
 *
 * In source: `packages/maverick-runtime/assets/skills/`
 * In dist:   `packages/maverick-runtime/dist/assets/skills/`
 *
 * Both are tried so the resolution works in dev (ts-node / vitest direct import)
 * and production (after `tsc` + `copy-assets.mjs`).
 */
export function resolveBundledSkillsDir(): string {
  const thisDir = dirname(fileURLToPath(import.meta.url));

  // When running from dist/, assets are at ../dist/assets/skills/ relative to dist/resources.js
  const distSkills = join(thisDir, "assets", "skills");
  if (existsSync(distSkills)) {
    return resolve(distSkills);
  }

  // When running from src/, assets are at ../assets/skills/ relative to src/resources.ts
  const srcSkills = join(thisDir, "..", "assets", "skills");
  if (existsSync(srcSkills)) {
    return resolve(srcSkills);
  }

  // Fallback: return the dist path anyway so errors are clear
  return resolve(distSkills);
}

/**
 * Per-profile skill roots. `common` is shared; each profile can add its own folder. This keeps
 * progressive disclosure small and prevents legal skills leaking into creator/admin sessions.
 */
export function resolveSkillDirs(profileId: string): string[] {
  const root = resolveBundledSkillsDir();
  const candidates = [join(root, "common"), join(root, profileId.replace(/^maverick-/, ""))];
  return candidates.filter((path) => existsSync(path));
}

export function resolveLegalDocsDir(): string {
  const thisDir = dirname(fileURLToPath(import.meta.url));
  const distDocs = join(thisDir, "assets", "legal-docs");
  if (existsSync(distDocs)) return resolve(distDocs);
  return resolve(join(thisDir, "..", "assets", "legal-docs"));
}

export function resolveSdkDocsDir(): string {
  const thisDir = dirname(fileURLToPath(import.meta.url));
  const packageRoot = join(thisDir, "..", "..", "maverick");
  const candidates = [join(packageRoot, "docs"), join(packageRoot, "examples")];
  return candidates.find((path) => existsSync(path)) ?? candidates[0]!;
}

/**
 * All SDK documentation roots that a creator worker may read. Keeping docs,
 * examples, and schemas separate avoids pretending `resolveSdkDocsDir` selected
 * more than one directory.
 */
export function resolveSdkDocRoots(): string[] {
  const thisDir = dirname(fileURLToPath(import.meta.url));
  const packageRoot = join(thisDir, "..", "..", "maverick");
  return ["docs", "examples", "schemas"]
    .map((entry) => resolve(join(packageRoot, entry)))
    .filter((path) => existsSync(path));
}
