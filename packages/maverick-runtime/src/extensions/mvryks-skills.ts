/**
 * Progressive-disclosure skills and context documents.
 *
 * Skills advertise only names/descriptions in the prompt. Legal/admin profiles are
 * blocked from the built-in `read` tool, so this extension provides the two safe
 * readers they need: `skill_read` for skill bodies and `context_doc_read` for
 * firm/jurisdiction/SDK documents under host-provided roots.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { Type } from "typebox";
import type { ExtensionFactory } from "maverick";

export interface MvryksSkillDescriptor {
  readonly name: string;
  readonly description: string;
  readonly location: string;
}

export interface MvryksSkillsExtensionOptions {
  readonly roots: ReadonlyArray<string>;
  readonly skills?: ReadonlyArray<MvryksSkillDescriptor>;
  readonly getSkills?: () => ReadonlyArray<MvryksSkillDescriptor>;
  readonly docsRoots?: ReadonlyArray<string>;
  readonly maxBytes?: number;
}

const parseSkill = (path: string, description: string): MvryksSkillDescriptor => ({
  name: basename(join(path, "..")),
  description,
  location: path,
});

export function discoverMvryksSkills(roots: ReadonlyArray<string>): MvryksSkillDescriptor[] {
  const out: MvryksSkillDescriptor[] = [];
  for (const root of roots) {
    if (!existsSync(root) || lstatSync(resolve(root)).isSymbolicLink()) continue;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const file = join(root, entry.name, "SKILL.md");
      if (!existsSync(file) || lstatSync(file).isSymbolicLink() || !isPathInside(root, file)) continue;
      const text = readFileSync(file, "utf8");
      const match = /^description:\s*(.+)$/m.exec(text);
      out.push(parseSkill(file, match?.[1]?.trim() ?? "Specialized skill"));
    }
  }
  return out;
}

const normalizeForCompare = (value: string): string => {
  const resolved = resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
};

const canonicalizePath = (target: string): string => {
  const resolved = resolve(target);
  try {
    return realpathSync.native(resolved);
  } catch {
    const parent = dirname(resolved);
    if (parent !== resolved) {
      return join(canonicalizePath(parent), basename(resolved));
    }
    return resolved;
  }
};

export function isPathInside(root: string, candidate: string): boolean {
  const rootCanonical = normalizeForCompare(canonicalizePath(root));
  const candidateCanonical = normalizeForCompare(canonicalizePath(candidate));
  const rel = relative(rootCanonical, candidateCanonical);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

const isSafeRegularFileInside = (roots: ReadonlyArray<string>, filePath: string): string | null => {
  const resolved = resolve(filePath);
  if (!existsSync(resolved)) return null;
  const stat = lstatSync(resolved);
  if (stat.isSymbolicLink() || !stat.isFile()) return null;
  const realFile = realpathSync.native(resolved);
  for (const root of roots) {
    if (!existsSync(root) || lstatSync(resolve(root)).isSymbolicLink()) continue;
    if (isPathInside(root, realFile)) {
      return realFile;
    }
  }
  return null;
};

export function resolveDocPath(
  roots: ReadonlyArray<string>,
  requested: string
): string | null {
  for (const root of roots) {
    const candidate = isAbsolute(requested) ? requested : join(root, requested);
    const safe = isSafeRegularFileInside([root], candidate);
    if (safe !== null) {
      return resolve(candidate);
    }
  }
  return null;
}

const unavailable = (name: string) => ({
  content: [
    {
      type: "text" as const,
      text: `"${name}" is not available for this profile.`,
    },
  ],
  details: undefined,
});

export function createMvryksSkillsExtension(
  options: MvryksSkillsExtensionOptions,
): ExtensionFactory {
  return (pi) => {
    const maxBytes = options.maxBytes ?? 64 * 1024;
    const staticSkills =
      options.skills ??
      discoverMvryksSkills(options.roots.length > 0 ? options.roots : []);
    const currentSkills = () => options.getSkills?.() ?? staticSkills;

    pi.registerTool({
      name: "skill_read",
      label: "skill read",
      description: "Load a specialized skill's instructions by name. Use only when the task matches the skill description.",
      promptSnippet: "Load a specialized skill's instructions by name",
      promptGuidelines: ["Load only the skill that matches the current task; do not read every skill."],
      parameters: Type.Object({ name: Type.String({ description: "Skill name" }) }),
      exposure: "direct",
      execute: async (_toolCallId, params) => {
        const name = params.name.trim();
        if (
          name.length === 0 ||
          name !== params.name ||
          name.includes("/") ||
          name.includes("\\") ||
          name.includes("..")
        ) {
          return unavailable(`Skill "${params.name}"`);
        }
        const descriptor = currentSkills().find((skill) => skill.name === name);
        const candidates = [
          ...(descriptor?.location ? [descriptor.location] : []),
          ...options.roots.map((root) => join(root, name, "SKILL.md")),
        ];
        for (const file of candidates) {
          if (basename(file) !== "SKILL.md") continue;
          const safe = isSafeRegularFileInside(options.roots, file);
          if (!safe) continue;
          const text = readFileSync(safe, "utf8");
          return {
            content: [{ type: "text", text: text.slice(0, maxBytes) }],
            details: undefined,
          };
        }
        return unavailable(`Skill "${params.name}"`);
      },
    });

    pi.registerTool({
      name: "context_doc_read",
      label: "context doc read",
      description:
        "Read a firm/jurisdiction or SDK context document by path under the allowed documentation roots.",
      promptSnippet: "Read a context document under the allowed documentation roots",
      promptGuidelines: ["Pass a path relative to a documented root; never assume arbitrary filesystem access."],
      parameters: Type.Object({
        path: Type.String({ description: "Path relative to a documentation root, or an absolute path inside one" })
      }),
      exposure: "direct",
      execute: async (_toolCallId, params) => {
        const roots = options.docsRoots ?? [];
        const file = resolveDocPath(roots, params.path);
        if (file === null) return unavailable(`Context document "${params.path}"`);
        const text = readFileSync(file, "utf8");
        return {
          content: [{ type: "text", text: text.slice(0, maxBytes) }],
          details: undefined,
        };
      },
    });
  };
}
