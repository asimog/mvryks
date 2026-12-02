/**
 * Inline extension that injects `ContextAssembler`'s prompt sections and authoritative
 * tool loadout (`selectedTools`) into Pi's `before_agent_start` without setting
 * `customPrompt` or duplicating profile prompt assembly.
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
  getSelectedToolNames?: (() => ReadonlyArray<string> | undefined) | undefined;
}

export function createMvryksContextExtension(
  getContext: () => MvryksContextProvider,
): ExtensionFactory {
  return (pi) => {
    pi.on("before_agent_start", (event) => {
      const ctx = getContext();
      const profile = ctx.profileId ?? "maverick-legal";
      const options = event.systemPromptOptions;

      const selectedTools = ctx.getSelectedToolNames?.();
      if (selectedTools !== undefined) {
        options.selectedTools = [...selectedTools];
      }

      const sections = options.sections;
      const assembled = ctx.promptSections ?? {};
      const identityParts = [
        assembled.mvryks_identity,
        `Actor: \`${ctx.actorHandle}\` (${ctx.actorRole}); profile: \`${profile}\`${
          ctx.assignmentId ? `; assignment: \`${ctx.assignmentId}\`` : ""
        }.`,
        !assembled.mvryks_identity && ctx.instructions ? `Profile instructions: ${ctx.instructions}` : "",
        ctx.matterId ? `Active matter: \`${ctx.matterId}\`.` : "No active matter (global conversation).",
      ].filter(Boolean);
      sections.mvryks_identity = identityParts.join("\n");

      if (assembled.matter_scope) sections.matter_scope = assembled.matter_scope;
      if (assembled.legal_context) sections.legal_context = assembled.legal_context;
      if (assembled.tool_loadout) sections.tool_loadout = assembled.tool_loadout;

      const skills = ctx.skills ?? [];
      if (skills.length > 0) {
        sections.skills = [
          "Load a skill with `skill_read` only when the task matches its description:",
          ...skills.map((skill) => `- ${skill.name}: ${skill.description}`),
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
