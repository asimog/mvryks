/**
 * Public extension SDK contracts shared by first-party and third-party packs.
 *
 * Declarative packs contribute manifest data; providers listed here are identified by contract id
 * and resolved by `ContributionRegistry`. Extension code that runs executes only inside the
 * OS-isolated worker, never in the `mvryks` backend process.
 */

export const CONTRACT_KEYS = [
  "jurisdiction.provider",
  "court.adapter",
  "legal.source",
  "citation.resolver",
  "procedure.provider",
  "contract.type",
  "workflow.provider",
  "document.processor",
  "knowledge.retrieval",
  "reviewTable.schema",
  "event.type"
] as const

export type ContractKey = (typeof CONTRACT_KEYS)[number]

export interface KnowledgeHit {
  readonly documentId: string
  readonly matterId: string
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

export interface LegalSourceProvider {
  readonly id: string
  readonly contract: "legal.source"
  readonly name: string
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
