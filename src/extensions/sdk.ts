/**
 * Public extension SDK contracts shared by first-party and third-party packs.
 *
 * Declarative packs contribute manifest data; providers listed here are identified by contract id
 * and resolved by `ContributionRegistry`. Extension code that runs executes only inside the
 * OS-isolated worker, never in the `mvryks` backend process.
 */

export const PROVIDER_CONTRACT_KEYS = [
  "jurisdiction.provider",
  "court.adapter",
  "statute.source",
  "caseLaw.source",
  "citation.resolver",
  "procedure.provider",
  "practiceArea.config",
  "workflow.provider",
  "document.processor",
  "knowledge.retrieval",
  "research.provider",
  "editor.engine",
  "editor.engine.word",
  "editor.engine.cell",
  "editor.engine.pdf",
  "editor.engine.text",
  "viewer.engine.word",
  "viewer.engine.cell",
  "viewer.engine.pdf",
  "viewer.engine.text",
  "extension.runtime"
] as const

export type ProviderContractKey = (typeof PROVIDER_CONTRACT_KEYS)[number]

export const CONTRIBUTION_CONTRACT_KEYS = [
  "skill",
  "tool",
  "command",
  "hook",
  "ui.panel",
  "contract.type",
  "reviewTable.schema",
  "event.type",
  "customField.seed",
  "matterType.seed",
  "practiceArea.seed"
] as const

export const CONTRACT_KEYS = [
  ...PROVIDER_CONTRACT_KEYS,
  ...CONTRIBUTION_CONTRACT_KEYS
] as const

export type ContractKey = (typeof CONTRACT_KEYS)[number]

export interface KnowledgeHit {
  readonly documentId: string
  readonly scopeKind: "matter" | "personal" | "firm" | "legal_source"
  readonly matterId: string | null
  readonly scopeOwnerId: string | null
  readonly legalSourceId: string | null
  readonly title: string
  readonly chunkNo: number
  readonly score: number
  readonly snippet: string
  readonly sourceSha256: string
}

export interface KnowledgeProvider {
  readonly id: string
  readonly contract: "knowledge.retrieval"
  readonly chunkSize: number
  readonly overlap: number
  readonly topK: number
}

export interface CourtAdapter {
  readonly id: string
  readonly contract: "court.adapter"
  readonly jurisdiction: string
  readonly courts: ReadonlyArray<string>
  readonly conventions: Readonly<Record<string, string>>
}

export interface CitationResolver {
  readonly id: string
  readonly contract: "citation.resolver"
  readonly jurisdiction: string
  readonly conventions: ReadonlyArray<string>
}

export interface StatuteSourceProvider {
  readonly id: string
  readonly contract: "statute.source"
  readonly name: string
  readonly jurisdiction: string
  readonly networkRequired: boolean
}

export interface CaseLawSourceProvider {
  readonly id: string
  readonly contract: "caseLaw.source"
  readonly name: string
  readonly jurisdiction: string
  readonly networkRequired: boolean
}

export interface ProcedureProvider {
  readonly id: string
  readonly contract: "procedure.provider"
  readonly matterTypes: ReadonlyArray<string>
  readonly steps: ReadonlyArray<{ readonly key: string; readonly label: string }>
}

export interface ContractTypeProvider {
  readonly id: string
  readonly contract: "contract.type"
  readonly contractTypes: ReadonlyArray<string>
}

export interface WorkflowProvider {
  readonly id: string
  readonly contract: "workflow.provider"
  readonly steps: ReadonlyArray<{ readonly key: string; readonly label: string }>
}

export interface DocumentProcessor {
  readonly id: string
  readonly contract: "document.processor"
  readonly lifecycle: "pre-register" | "post-register" | "on-demand"
  readonly produces: "text" | "chunks" | "metadata"
}

export interface ExtensionRuntimeContext {
  readonly extensionId: string
  readonly version: string
  readonly workspaceRoot: string
  readonly capabilities: ReadonlyArray<string>
}

/** Worker-side extension entrypoint. The backend never imports this module. */
export interface ExtensionModule {
  readonly activate?: (ctx: ExtensionRuntimeContext) => Promise<void> | void
  readonly deactivate?: () => Promise<void> | void
}
