/** Cross-feature surface for the editor feature. */
export { EditorSessionService } from "./service.ts"
export type {
  EditorSessionInfo,
  ListedEditorAdapter,
  OpenEditorSessionInput,
  OpenEditorSessionResult,
  SaveEditorSessionBytesInput
} from "./service.ts"
export { viewerContractForKind, contractForEditorKind } from "./adapters.ts"
export type { EditorAdapter, EditorAdapterDescriptor, EditorHostKind, EditorMode } from "./adapters.ts"
export {
  EditorAdapterDescriptorSchema,
  EditorAdaptersInputSchema,
  EditorAdaptersOutputSchema,
  EditorCloseOutputSchema,
  EditorDocKindSchema,
  EditorModeSchema,
  EditorOpenInputSchema,
  EditorOpenOutputSchema,
  EditorSaveInputSchema,
  EditorSessionInfoOutputSchema,
  EditorTokenInputSchema
} from "./schemas.ts"
