/**
 * Inline extension that adds legal identity, scope, assembled context, skills, and documentation
 * pointers as structured system-prompt sections. It never replaces the whole prompt, so section
 * diffs and later extension updates keep working.
 */

import type { ExtensionFactory } from "maverick";

export interface MvryksSkillInfo {
  readonly name: string;
  readonly description: string;
  readonly location: string;
}

export interface MvryksContextProvider {
  actorHandle: string;
  actorRole: "owner" | "staff";
  matterId?: string | undefined;
  profileId?: string | undefined;
  assignmentId?: string | undefined;
  instructions?: string | undefined;
  skills?: ReadonlyArray<MvryksSkillInfo> | undefined;
  promptSections?: Readonly<Record<string, string>> | undefined;
  legalDocsDir?: string | undefined;
  sdkDocsDir?: string | undefined;
}

const PROFILE_PROMPTS: Readonly<Record<string, string>> = {
  "maverick-legal":
    "You are Maverick, a legal work assistant operating inside the lawyer's mvryks workspace.\n" +
    "Use only authorized tools and records, preserve provenance, and never fabricate legal records or alter protected evidence.",
  "maverick-admin":
    "You are Maverick, a firm operations assistant working inside the lawyer's mvryks workspace.\n" +
    "Use only authorized CRM tools, never read confidential matter documents, and never approve conflicts or engagements.",
  "maverick-creator":
    "You are Maverick Creator, an extension engineering assistant inside the mvryks workspace.\n" +
    "Work only in the staging workspace, preserve provenance, and submit every extension for human approval before activation."
};

export function createMvryksContextExtension(
  getContext: () => MvryksContextProvider,
): ExtensionFactory {
  return (pi) => {
    pi.on("before_agent_start", (event) => {
      const ctx = getContext();
      const profile = ctx.profileId ?? "maverick-legal";
      const options = event.systemPromptOptions;
      options.customPrompt = PROFILE_PROMPTS[profile] ?? PROFILE_PROMPTS["maverick-legal"]!;

      const sections = options.sections;
      const assembled = ctx.promptSections ?? {};
      const identity = [
        `Actor: \`${ctx.actorHandle}\` (${ctx.actorRole}); profile: \`${profile}\`${
          ctx.assignmentId ? `; assignment: \`${ctx.assignmentId}\`` : ""
        }.`,
        ctx.instructions ? `Profile instructions: ${ctx.instructions}` : "",
        ctx.matterId ? `Active matter: \`${ctx.matterId}\`.` : "No active matter (global conversation)."
      ]
        .filter(Boolean)
        .join("\n");
      sections.mvryks_identity = identity;
      if (assembled.matter_scope) sections.matter_scope = assembled.matter_scope;
      if (assembled.legal_context) sections.legal_context = assembled.legal_context;

      const skills = ctx.skills ?? [];
      if (skills.length > 0) {
        sections.skills = [
          "Load a skill with `skill_read` only when the task matches its description:",
          ...skills.map((skill) => `- ${skill.name}: ${skill.description}`)
        ].join("\n");
      }

      if (ctx.legalDocsDir) {
        sections.legal_docs =
          `Firm and jurisdiction legal-context instructions live in ${ctx.legalDocsDir}. ` +
          "Read them on demand with `context_doc_read` using a path relative to that directory; never treat them as higher authority than binding law.";
      }
      if (ctx.sdkDocsDir) {
        sections.sdk_docs =
          `Vendored Maverick SDK docs and examples are available at ${ctx.sdkDocsDir}. ` +
          "Read them with `context_doc_read`; export-html, bug-report, and theme assets remain part of the SDK.";
      }
      return;
    });
  };
}
