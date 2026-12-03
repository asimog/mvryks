export { ContextAssembler, selectFirmPolicyFields } from "./service.ts"
export { LegalContextResolver } from "./LegalContextResolver.ts"
export type {
  AssembleContextInput,
  AssembledContext,
  AssignmentProfileContext,
  ContextClarification,
  ContextFields,
  ContextPurpose,
  ContextTier,
  FieldResolution,
  FirmPolicyRow
} from "./service.ts"
export type {
  CONTEXT_PRECEDENCE_ORDER,
  ContextSourceTier,
  MissingContextPrompt,
  ResolveLegalContextInput,
  ResolvedFieldTrace,
  ResolvedLegalContext
} from "./LegalContextResolver.ts"
export {
  ContextAssembleInputSchema,
  ContextSetFirmPolicyInputSchema,
  ContextSetLawyerProfileInputSchema
} from "./schemas.ts"