import type { KnowledgeProvider } from "../../../../src/extensions/sdk.ts"

/**
 * Declarative knowledge-rag pack. Retrieval itself is executed by `mvryks` KnowledgeService using
 * the provider config contributed here; no extension code runs in the backend process.
 */
export const knowledgeRagProvider: KnowledgeProvider = {
  id: "mvryks.knowledge-rag.local-hybrid",
  contract: "knowledge.retrieval",
  chunkSize: 800,
  overlap: 100,
  topK: 5
}
